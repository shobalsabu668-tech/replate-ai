"""HTTP routes for the Predict AI service."""

from __future__ import annotations

import hmac
import logging
import time
from datetime import datetime

import sklearn
from fastapi import APIRouter, Depends, Header, HTTPException, status

from app import __version__
from app.config import settings
from app.schemas import ForecastRequest, ForecastResponse
from app.services import forecasting
from app.services.store import ModelStore

log = logging.getLogger("replate.ml.api")
router = APIRouter()
store = ModelStore(settings.model_dir)


def require_api_key(x_api_key: str | None = Header(default=None)) -> None:
    """Shared-secret authentication between the web server and this service."""
    if not settings.requires_api_key:
        return
    if not x_api_key or not hmac.compare_digest(x_api_key.encode(), settings.api_key.encode()):  # type: ignore[union-attr]
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or missing API key")


@router.get("/health")
def health() -> dict:
    return {
        "status": "ok",
        "service": "replate-ml-api",
        "version": __version__,
        "scikit_learn": sklearn.__version__,
        "model_store_writable": store.writable(),
        "cached_models": store.count(),
        "auth_required": settings.requires_api_key,
    }


@router.post("/v1/forecasts/run", response_model=ForecastResponse, dependencies=[Depends(require_api_key)])
def run_forecast(request: ForecastRequest) -> ForecastResponse:
    if len(request.observations) > settings.max_observations:
        raise HTTPException(status_code=413, detail=f"At most {settings.max_observations} observations per request")
    items = {o.menu_item.lower() for o in request.observations}
    if len(items) > settings.max_menu_items:
        raise HTTPException(status_code=413, detail=f"At most {settings.max_menu_items} menu items per request")

    started = time.perf_counter()
    fp = forecasting.fingerprint(request)
    model = store.load(request.organization_id, fp)
    source = "loaded_from_cache"
    if model is None:
        try:
            model = forecasting.train(request)
        except ValueError as error:
            raise HTTPException(status_code=422, detail=str(error)) from error
        store.save(request.organization_id, fp, model)
        source = "trained"

    result = forecasting.forecast(model, request)
    trained_at = datetime.fromisoformat(model.trained_at)
    version = f"{model.algorithm}-{trained_at:%Y%m%dT%H%M%SZ}-{fp[:8]}"
    log.info(
        "forecast run",
        extra={"source": source, "rows": model.rows, "algorithm": model.algorithm, "ms": round((time.perf_counter() - started) * 1000)},
    )
    return ForecastResponse(
        model_version=version,
        model_ref=f"{request.organization_id}/{fp}",
        model_source=source,
        data_fingerprint=fp,
        trained_at=trained_at,
        is_synthetic=request.is_synthetic,
        dataset={
            "rows": model.rows,
            "menu_items": len(model.units),
            "start": model.data_start,
            "end": model.data_end,
            "excluded_items": model.excluded_items,
        },
        evaluation=model.evaluation,
        interval=result["interval"],
        forecasts=result["forecasts"],
        backtest=model.backtest,
        patterns=result["patterns"],
        feature_spec={
            "numeric": model.numeric,
            "categorical": model.categorical,
            "uses_expected_customers": model.use_expected_customers,
            "min_lag_days": 7,
            "max_horizon_days": 7,
        },
        warnings=result["warnings"],
    )
