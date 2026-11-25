"""Service configuration from environment variables."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Settings:
    api_key: str | None
    model_dir: Path
    max_observations: int
    max_menu_items: int
    environment: str

    @property
    def requires_api_key(self) -> bool:
        return bool(self.api_key)


def _load_dotenv(path: Path) -> None:
    """Minimal .env loader for local development (does not override real env vars)."""
    if not path.exists():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


def load_settings() -> Settings:
    base = Path(__file__).resolve().parent.parent
    _load_dotenv(base / ".env")
    return Settings(
        api_key=(os.getenv("ML_API_KEY") or "").strip() or None,
        # Outside the repository by default; set MODEL_DIR on the host (e.g. a persistent disk).
        model_dir=Path(os.getenv("MODEL_DIR") or Path.home() / ".replate-ai" / "ml-models"),
        max_observations=int(os.getenv("ML_MAX_OBSERVATIONS", "50000")),
        max_menu_items=int(os.getenv("ML_MAX_MENU_ITEMS", "60")),
        environment=os.getenv("ENVIRONMENT", "development"),
    )


settings = load_settings()
