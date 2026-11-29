"""Model artefact store (joblib on local disk).

Artefacts are keyed by organisation and training-data fingerprint, so an
identical request reuses ("loads") the trained model instead of retraining.
The store is a cache: on hosts with ephemeral disks (e.g. Render free tier)
artefacts may disappear, in which case the model is simply retrained.
"""

from __future__ import annotations

import logging
import re
from pathlib import Path

import joblib

from app.services.forecasting import PIPELINE_VERSION, TrainedModel

log = logging.getLogger("replate.ml.store")
_SAFE = re.compile(r"^[A-Za-z0-9-]{1,64}$")


class ModelStore:
    def __init__(self, root: Path):
        self.root = root

    def _path(self, organization_id: str, fp: str) -> Path:
        if not _SAFE.match(organization_id) or not re.fullmatch(r"[a-f0-9]{64}", fp):
            raise ValueError("Invalid model reference")
        return self.root / organization_id / f"{fp}.joblib"

    def load(self, organization_id: str, fp: str) -> TrainedModel | None:
        path = self._path(organization_id, fp)
        if not path.exists():
            return None
        try:
            model = joblib.load(path)
            if not isinstance(model, TrainedModel) or getattr(model, "pipeline_version", None) != PIPELINE_VERSION:
                return None  # trained by an older pipeline -> retrain
            return model
        except Exception:  # corrupted or incompatible artefact -> retrain
            log.warning("could not load model artefact; retraining", extra={"path": str(path)})
            return None

    def save(self, organization_id: str, fp: str, model: TrainedModel) -> None:
        path = self._path(organization_id, fp)
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            joblib.dump(model, path, compress=3)
        except OSError:
            log.warning("model store not writable; continuing without caching")

    def writable(self) -> bool:
        try:
            self.root.mkdir(parents=True, exist_ok=True)
            probe = self.root / ".probe"
            probe.write_text("ok")
            probe.unlink()
            return True
        except OSError:
            return False

    def count(self) -> int:
        return sum(1 for _ in self.root.glob("*/*.joblib")) if self.root.exists() else 0
