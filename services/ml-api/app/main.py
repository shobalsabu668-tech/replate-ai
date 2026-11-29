"""FastAPI application entry point.

Run locally:   uvicorn app.main:app --reload --port 8000
Production:    uvicorn app.main:app --host 0.0.0.0 --port $PORT
"""

from __future__ import annotations

import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app import __version__
from app.api import router
from app.config import settings

logging.basicConfig(level=logging.INFO, format='{"level":"%(levelname)s","logger":"%(name)s","message":"%(message)s"}')
log = logging.getLogger("replate.ml")

if not settings.requires_api_key:
    if settings.environment == "production":
        # Fail closed: a public, CPU-heavy training endpoint must never run unauthenticated.
        raise RuntimeError(
            "ML_API_KEY is not set but ENVIRONMENT=production. Set ML_API_KEY (the same value as the web app's "
            "ML_API_KEY) before starting the service."
        )
    log.warning("ML_API_KEY is not set — the forecasting endpoint is unauthenticated (acceptable for local development only)")

app = FastAPI(
    title="REPLATE AI — Predict AI",
    version=__version__,
    description="Leakage-free food demand forecasting with transparent baselines and held-out evaluation.",
    docs_url="/docs" if settings.environment != "production" else None,
    redoc_url=None,
)


@app.exception_handler(RequestValidationError)
async def validation_handler(_: Request, exc: RequestValidationError) -> JSONResponse:
    errors = [
        {"loc": [str(p) for p in e.get("loc", [])][:6], "message": e.get("msg", "invalid")} for e in exc.errors()[:20]
    ]
    return JSONResponse(status_code=422, content={"detail": "Invalid request", "errors": errors})


@app.exception_handler(Exception)
async def unhandled_handler(_: Request, exc: Exception) -> JSONResponse:
    log.exception("unhandled error: %s", type(exc).__name__)
    return JSONResponse(status_code=500, content={"detail": "Internal error while forecasting"})


app.include_router(router)
