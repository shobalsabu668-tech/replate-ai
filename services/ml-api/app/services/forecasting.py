"""Predict AI orchestration: evaluate, select, refit and forecast.

Policy (documented in docs/ML_MODEL_CARD.md):

* Rows are "feature-ready" when at least one same-weekday lag (7–28 days) exists.
* Evaluation uses a strict time-ordered split: the last max(14, 20 %) of
  feature-ready dates are held out; models never see them during fitting.
* < 21 feature-ready dates  -> ``insufficient_data``: no metrics are reported;
  the transparent baseline is used for forecasts.
* 21–41 feature-ready dates -> ``baseline_only``: only the baseline is evaluated;
  ML models are not trained (too little data for a fair comparison).
* ≥ 42 feature-ready dates  -> ``evaluated``: baseline, linear regression and
  random forest are compared on the same held-out rows. An ML model is selected
  only if its MAE beats the baseline by at least 1 %.
* Held-out days are scored with the information a real forecast has. The web
  app sends no advance information about forecast days, so each test day's
  expected customers are replaced by the same-weekday 4-week mean and its
  holiday/event flags by "none", exactly as ``build_future_frame`` does
  without future inputs. Otherwise evaluation would be optimistic and the
  uncertainty too narrow for the forecasts users actually get.
* Uncertainty: per-item split-conformal quantiles of held-out residuals
  (actual − predicted) of the selected model, only when an item has ≥ 14
  residuals. The finite-sample order statistic keeps the stated coverage for
  exchangeable residuals, where a plain empirical quantile of ~20 values
  under-covers.
* Recommended preparation = prediction + the conformal residual quantile at the
  requested service level (never negative), so it would have covered demand on
  at least that share of comparable days.
"""

from __future__ import annotations

import hashlib
import json
import math
from dataclasses import dataclass, field
from datetime import UTC, datetime

import numpy as np
import pandas as pd

from app.models import ML_FACTORIES, baseline_predict
from app.schemas import ForecastRequest
from app.services import metrics
from app.services.features import (
    MIN_LAG_DAYS,
    build_future_frame,
    build_training_frame,
    feature_columns,
    observations_frame,
)

MIN_READY_DATES_FOR_EVALUATION = 21
MIN_READY_DATES_FOR_ML = 42
MIN_TEST_DATES = 14
TEST_FRACTION = 0.2
MIN_RESIDUALS_PER_ITEM = 14
ML_MIN_IMPROVEMENT = 0.01
EXPECTED_CUSTOMERS_MIN_COVERAGE = 0.8
INTERVAL_QUANTILES = (0.1, 0.9)
MAX_BACKTEST_POINTS = 3000
# Bump when training or evaluation changes, so cached models are retrained.
# 2: forecast-time scoring of held-out days, split-conformal quantiles, scale-free ML target.
PIPELINE_VERSION = "2"


def fingerprint(request: ForecastRequest) -> str:
    """Stable SHA-256 of the training data (order-independent)."""
    rows = sorted(
        (
            o.date.isoformat(),
            o.menu_item.lower(),
            round(o.quantity_prepared, 6),
            round(o.quantity_served, 6),
            o.unit,
            o.expected_customers,
            o.is_holiday,
            (o.special_event or "").strip(),
        )
        for o in request.observations
    )
    payload = json.dumps(rows, separators=(",", ":"), default=str)
    return hashlib.sha256(payload.encode()).hexdigest()


@dataclass
class TrainedModel:
    """Everything needed to forecast again without retraining."""

    algorithm: str
    pipeline: object | None
    numeric: list[str]
    categorical: list[str]
    use_expected_customers: bool
    expected_fill: dict[str, float]
    evaluation: dict
    residuals_by_item: dict[str, list[float]]
    backtest: list[dict]
    excluded_items: list[str]
    units: dict[str, str]
    data_start: str
    data_end: str
    rows: int
    trained_at: str
    warnings: list[str] = field(default_factory=list)
    pipeline_version: str = PIPELINE_VERSION


def _split_dates(ready_dates: list[pd.Timestamp]) -> tuple[list[pd.Timestamp], list[pd.Timestamp]]:
    n_test = max(MIN_TEST_DATES, math.ceil(len(ready_dates) * TEST_FRACTION))
    return ready_dates[:-n_test], ready_dates[-n_test:]


def conformal_quantile(residuals: list[float] | np.ndarray, level: float, side: str = "upper") -> float:
    """Split-conformal order statistic of held-out residuals.

    upper: the ceil((n + 1) · level)-th smallest residual, so a new exchangeable
    residual is at or below it with probability ≥ level (capped at the largest,
    which guarantees n / (n + 1)). lower: the floor((n + 1) · level)-th smallest
    (at least the smallest), so a new residual is below it with probability ≤ level.
    """
    r = np.sort(np.asarray(residuals, dtype=float))
    n = len(r)
    if n == 0:
        raise ValueError("No residuals")
    if side == "upper":
        k = math.ceil((n + 1) * level - 1e-9)
        return float(r[min(max(k, 1), n) - 1])
    k = math.floor((n + 1) * level + 1e-9)
    return float(r[min(max(k, 1), n) - 1])


def max_conformal_level(n: int) -> float:
    """The highest one-sided coverage n held-out residuals can guarantee."""
    return n / (n + 1)


def _as_forecast_time(frame: pd.DataFrame) -> pd.DataFrame:
    """Target-day context as a forecast without future inputs sees it (see build_future_frame)."""
    frame = frame.copy()
    frame["expected_customers"] = np.nan
    frame["is_holiday"] = 0
    frame["has_event"] = 0
    return frame


def _fill_expected(frame: pd.DataFrame, fill: dict[str, float]) -> pd.DataFrame:
    frame = frame.copy()
    values = frame["expected_customers"].astype(float)
    values = values.fillna(frame["expected_customers_sw_mean4"])
    values = values.fillna(frame["menu_item"].map(fill))
    frame["expected_customers"] = values
    return frame


def train(request: ForecastRequest) -> TrainedModel:
    warnings: list[str] = []
    df = observations_frame(o.model_dump() for o in request.observations)

    # Each item must use a single unit dimension; otherwise its series is incomparable.
    unit_counts = df.groupby("menu_item")["unit"].nunique()
    excluded = sorted(unit_counts[unit_counts > 1].index.tolist())
    if excluded:
        warnings.append(f"Excluded {len(excluded)} item(s) with mixed units: {', '.join(excluded[:5])}.")
        df = df[~df["menu_item"].isin(excluded)]
    if df.empty:
        raise ValueError("No usable observations after excluding items with mixed units.")
    units = df.groupby("menu_item")["unit"].first().to_dict()

    origin = df["date"].min()
    frame = build_training_frame(df, origin)
    ready = frame[~frame["sw_mean4"].isna()].copy()
    ready_dates = sorted(ready["date"].unique())

    coverage = float(frame["expected_customers"].notna().mean()) if len(frame) else 0.0
    use_expected = coverage >= EXPECTED_CUSTOMERS_MIN_COVERAGE
    expected_fill = frame.groupby("menu_item")["expected_customers"].median().fillna(0).to_dict() if use_expected else {}
    if 0 < coverage < EXPECTED_CUSTOMERS_MIN_COVERAGE:
        warnings.append(
            f"Expected customer counts cover only {coverage:.0%} of rows, so they are not used as a feature (needs ≥ 80%)."
        )
    numeric, categorical = feature_columns(use_expected)
    if use_expected:
        ready = _fill_expected(ready, expected_fill)

    n_dates = len(ready_dates)
    candidates: list[dict] = []
    residuals_by_item: dict[str, list[float]] = {}
    backtest: list[dict] = []
    pipeline = None
    selected = "historical_average"

    if n_dates < MIN_READY_DATES_FOR_EVALUATION:
        evaluation = {
            "status": "insufficient_data",
            "message": (
                f"Only {n_dates} day(s) have at least one week of prior history; {MIN_READY_DATES_FOR_EVALUATION} are needed "
                "before any accuracy can be measured. Forecasts use the transparent same-weekday average and carry no accuracy claim."
            ),
            "train_rows": len(ready),
            "test_rows": 0,
            "candidates": [],
            "selected_algorithm": selected,
            "selection_reason": "Insufficient history for evaluation; using the historical-average baseline.",
        }
    else:
        train_dates, test_dates = _split_dates(ready_dates)
        train_rows = ready[ready["date"].isin(train_dates)]
        test_rows = ready[ready["date"].isin(test_dates)]
        # Score test days with forecast-time information only (no advance knowledge).
        test_inputs = _as_forecast_time(test_rows)
        if use_expected:
            test_inputs = _fill_expected(test_inputs, expected_fill)
        y_test = test_rows["served"].to_numpy(dtype=float)

        predictions: dict[str, np.ndarray] = {}
        predictions["historical_average"] = np.clip(baseline_predict(test_rows), 0, None)
        fitted: dict[str, object] = {}
        if n_dates >= MIN_READY_DATES_FOR_ML:
            x_cols = numeric + categorical
            for name, factory in ML_FACTORIES.items():
                model = factory(numeric, categorical)
                model.fit(train_rows[x_cols], train_rows["served"].to_numpy(dtype=float))
                predictions[name] = np.clip(model.predict(test_inputs[x_cols]), 0, None)
                fitted[name] = model

        for name, pred in predictions.items():
            m = metrics.evaluate(y_test, pred)
            candidates.append({"algorithm": name, **m})

        baseline_mae = next(c["mae"] for c in candidates if c["algorithm"] == "historical_average")
        best = min(candidates, key=lambda c: (c["mae"] if c["mae"] is not None else math.inf))
        if best["algorithm"] != "historical_average" and baseline_mae is not None and best["mae"] is not None \
                and best["mae"] <= baseline_mae * (1 - ML_MIN_IMPROVEMENT):
            selected = best["algorithm"]
            improvement = (1 - best["mae"] / baseline_mae) * 100 if baseline_mae > 0 else 0.0
            reason = (
                f"{selected.replace('_', ' ').title()} had the lowest held-out MAE "
                f"({best['mae']:.2f} vs baseline {baseline_mae:.2f}, {improvement:.1f}% lower)."
            )
        elif n_dates < MIN_READY_DATES_FOR_ML:
            reason = (
                f"ML models need ≥ {MIN_READY_DATES_FOR_ML} days of feature-ready history (have {n_dates}); "
                "only the baseline was evaluated."
            )
        else:
            reason = "No ML model beat the historical-average baseline by at least 1% on held-out data, so the baseline is used."

        status = "evaluated" if n_dates >= MIN_READY_DATES_FOR_ML else "baseline_only"
        evaluation = {
            "status": status,
            "message": (
                f"Evaluated on the most recent {len(test_dates)} days ({len(test_rows)} item-days) held out from training."
                if status == "evaluated"
                else f"Baseline evaluated on the most recent {len(test_dates)} days. More history is needed to train ML models."
            ),
            "train_rows": len(train_rows),
            "test_rows": len(test_rows),
            "train_start": pd.Timestamp(train_dates[0]).date() if train_dates else None,
            "train_end": pd.Timestamp(train_dates[-1]).date() if train_dates else None,
            "test_start": pd.Timestamp(test_dates[0]).date(),
            "test_end": pd.Timestamp(test_dates[-1]).date(),
            "candidates": candidates,
            "selected_algorithm": selected,
            "selection_reason": reason,
        }

        chosen = predictions[selected]
        residuals = y_test - chosen
        for item, resid in pd.Series(residuals).groupby(test_rows["menu_item"].to_numpy()):
            residuals_by_item[str(item)] = [float(r) for r in resid.to_numpy()]
        for (_, row), pred in zip(test_rows.iterrows(), chosen):
            if len(backtest) >= MAX_BACKTEST_POINTS:
                break
            backtest.append({
                "menu_item": row["menu_item"],
                "date": pd.Timestamp(row["date"]).date().isoformat(),
                "actual": float(row["served"]),
                "predicted": float(round(pred, 3)),
            })

        if selected in ML_FACTORIES:
            # Refit the selected model on every feature-ready row for forecasting.
            pipeline = ML_FACTORIES[selected](numeric, categorical)
            pipeline.fit(ready[numeric + categorical], ready["served"].to_numpy(dtype=float))

    return TrainedModel(
        algorithm=selected,
        pipeline=pipeline,
        numeric=numeric,
        categorical=categorical,
        use_expected_customers=use_expected,
        expected_fill={str(k): float(v) for k, v in expected_fill.items()},
        evaluation=evaluation,
        residuals_by_item=residuals_by_item,
        backtest=backtest,
        excluded_items=excluded,
        units={str(k): str(v) for k, v in units.items()},
        data_start=df["date"].min().date().isoformat(),
        data_end=df["date"].max().date().isoformat(),
        rows=int(len(df)),
        trained_at=datetime.now(UTC).isoformat(),
        warnings=warnings,
    )


def _round_up(value: float, unit: str) -> float:
    if unit == "portions":
        return float(math.ceil(value - 1e-9))
    return float(math.ceil(value * 10 - 1e-9) / 10)


def forecast(model: TrainedModel, request: ForecastRequest) -> dict:
    df = observations_frame(o.model_dump() for o in request.observations)
    df = df[~df["menu_item"].isin(model.excluded_items)]
    last = df["date"].max()
    origin = pd.Timestamp(request.origin_date) if request.origin_date else last
    warnings = list(model.warnings)
    targets = [origin + pd.Timedelta(days=h) for h in range(1, request.horizon_days + 1)]
    # Every feature uses demand from at least MIN_LAG_DAYS earlier. Only warn when
    # some target date's 7-day lag falls after the latest observation.
    lagless = [t for t in targets if t - pd.Timedelta(days=MIN_LAG_DAYS) > last]
    if lagless:
        warnings.append(
            f"The latest observation is {last.date().isoformat()}; {len(lagless)} forecast date(s) from "
            f"{lagless[0].date().isoformat()} have no demand from 7 days earlier, so they rely on older history."
        )

    future_inputs: dict[tuple[str | None, pd.Timestamp], dict] = {}
    for fi in request.future_inputs:
        key = (fi.menu_item.lower() if fi.menu_item else None, pd.Timestamp(fi.date))
        future_inputs[key] = fi.model_dump()

    frame = build_future_frame(df, targets, future_inputs, pd.Timestamp(model.data_start))
    if model.use_expected_customers:
        frame = _fill_expected(frame, model.expected_fill)

    if model.pipeline is not None:
        preds = np.clip(model.pipeline.predict(frame[model.numeric + model.categorical]), 0, None)
    else:
        preds = np.clip(baseline_predict(frame), 0, None)

    q_lo, q_hi = INTERVAL_QUANTILES
    buffers: dict[str, float] = {}
    thin_items: set[str] = set()
    points = []
    stale_items: set[str] = set()
    for (_, row), pred in zip(frame.iterrows(), preds):
        item = row["menu_item"]
        unit = model.units.get(item, "portions")
        if np.isnan(pred):
            stale_items.add(item)
            continue
        resid = model.residuals_by_item.get(item, [])
        lower = upper = None
        buffer = 0.0
        if len(resid) >= MIN_RESIDUALS_PER_ITEM:
            lower = max(0.0, float(pred + conformal_quantile(resid, q_lo, "lower")))
            upper = max(0.0, float(pred + conformal_quantile(resid, q_hi, "upper")))
            buffer = max(0.0, conformal_quantile(resid, request.service_level, "upper"))
            buffers[item] = round(buffer, 3)
            if max_conformal_level(len(resid)) < request.service_level:
                thin_items.add(item)
        typical = row.get("typical_preparation")
        typical = None if typical is None or np.isnan(typical) else float(typical)
        points.append({
            "menu_item": item,
            "date": pd.Timestamp(row["date"]).date(),
            "unit": unit,
            "predicted_demand": round(float(pred), 3),
            "lower_bound": None if lower is None else round(lower, 3),
            "upper_bound": None if upper is None else round(upper, 3),
            "recommended_preparation": _round_up(float(pred) + buffer, unit),
            "typical_preparation": None if typical is None else round(typical, 3),
            "expected_surplus_if_typical": None if typical is None else round(max(0.0, typical - float(pred)), 3),
        })
    if stale_items:
        warnings.append(f"No forecast for {len(stale_items)} item(s) without enough recent history.")
    if thin_items:
        warnings.append(
            f"{len(thin_items)} item(s) have too few held-out days to guarantee a {request.service_level:.0%} service level; "
            "their buffer uses the largest observed shortfall."
        )
    items_without_interval = sorted({p["menu_item"] for p in points if p["lower_bound"] is None})
    if items_without_interval and model.evaluation["status"] != "insufficient_data":
        warnings.append(
            f"No uncertainty interval for {len(items_without_interval)} item(s) with fewer than "
            f"{MIN_RESIDUALS_PER_ITEM} held-out days; recommendations for them have no safety buffer."
        )
    elif model.evaluation["status"] == "insufficient_data":
        warnings.append("No uncertainty interval or safety buffer: there is not yet enough history to measure forecast error.")

    patterns = []
    for item, group in df.groupby("menu_item"):
        weekday_mean = group.groupby(group["date"].dt.isocalendar().day.astype(int))["served"].mean().round(3).to_dict()
        patterns.append({
            "menu_item": item,
            "unit": model.units.get(item, "portions"),
            "days_observed": int(len(group)),
            "weekday_mean": {int(k): float(v) for k, v in weekday_mean.items()},
        })

    interval = None
    n_resid = sum(len(v) for v in model.residuals_by_item.values())
    if buffers:
        interval = {
            "method": "Split-conformal quantiles of held-out residuals (actual − predicted) of the selected model, per menu item, scored with forecast-time information",
            "lower_quantile": q_lo,
            "upper_quantile": q_hi,
            "n_residuals": n_resid,
            "service_level": request.service_level,
            "buffer_by_item": buffers,
        }
    return {"forecasts": points, "patterns": patterns, "interval": interval, "warnings": warnings}
