"""Leakage-free feature engineering for daily menu-item demand.

Every feature for a target date ``t`` is computed ONLY from observations dated
``t - 7`` days or earlier. The same function builds features for historical
training rows and for future forecast dates, so:

* there is no look-ahead leakage during training or evaluation, and
* forecasts up to 7 days past the last observation need no recursive
  predictions — every lag they use is already observed.
"""

from __future__ import annotations

from collections.abc import Iterable

import numpy as np
import pandas as pd

MIN_LAG_DAYS = 7
SAME_WEEKDAY_LAGS = (7, 14, 21, 28)
ROLLING_LAGS = tuple(range(7, 14))  # the 7-day window ending 7 days before t

LAG_FEATURES = ["lag_7", "lag_14", "sw_mean4", "roll7_lag7", "item_mean_lag7"]
CONTEXT_FEATURES = ["is_holiday", "has_event", "trend"]
CATEGORICAL_FEATURES = ["weekday", "menu_item"]


def observations_frame(observations: Iterable[dict]) -> pd.DataFrame:
    """Normalise raw observations into a typed frame (one row per item/date)."""
    df = pd.DataFrame(list(observations))
    if df.empty:
        return pd.DataFrame(
            columns=["date", "menu_item", "served", "prepared", "unit", "expected_customers", "is_holiday", "has_event"]
        )
    df = df.rename(columns={"quantity_served": "served", "quantity_prepared": "prepared"})
    df["date"] = pd.to_datetime(df["date"])
    df["menu_item"] = df["menu_item"].astype(str).str.strip()
    # Menu items match case-insensitively (as in the web app's database), so
    # "Rice" and "rice" form one series under the item's most recent spelling.
    item_key = df["menu_item"].str.lower()
    latest_spelling = (
        df.assign(_key=item_key).sort_values("date", kind="stable").groupby("_key")["menu_item"].last()
    )
    df["menu_item"] = item_key.map(latest_spelling)
    df["served"] = df["served"].astype(float)
    df["prepared"] = df["prepared"].astype(float)
    if "expected_customers" not in df:
        df["expected_customers"] = np.nan
    df["expected_customers"] = pd.to_numeric(df["expected_customers"], errors="coerce")
    df["is_holiday"] = df.get("is_holiday", False)
    df["is_holiday"] = df["is_holiday"].fillna(False).astype(bool)
    events = df["special_event"] if "special_event" in df else pd.Series([None] * len(df))
    df["has_event"] = events.fillna("").astype(str).str.strip().ne("")
    # Keep the last record for duplicated (item, date) pairs.
    df = df.sort_values(["menu_item", "date"]).drop_duplicates(["menu_item", "date"], keep="last")
    return df[["date", "menu_item", "served", "prepared", "unit", "expected_customers", "is_holiday", "has_event"]].reset_index(drop=True)


def _lookup(series: pd.Series, targets: pd.DatetimeIndex, lag: int) -> np.ndarray:
    return series.reindex(targets - pd.Timedelta(days=lag)).to_numpy(dtype=float)


def _row_nanmean(matrix: np.ndarray) -> np.ndarray:
    counts = np.sum(~np.isnan(matrix), axis=1)
    sums = np.nansum(matrix, axis=1)
    with np.errstate(invalid="ignore", divide="ignore"):
        return np.where(counts > 0, sums / np.maximum(counts, 1), np.nan)


def lag_features(history: pd.DataFrame, targets: pd.DatetimeIndex) -> pd.DataFrame:
    """Features for ``targets`` using one item's ``history`` (indexed by date)."""
    served = history["served"]
    prepared = history["prepared"]
    expected = history["expected_customers"]

    out = pd.DataFrame(index=targets)
    lags = {lag: _lookup(served, targets, lag) for lag in SAME_WEEKDAY_LAGS}
    out["lag_7"] = lags[7]
    out["lag_14"] = lags[14]
    out["sw_mean4"] = _row_nanmean(np.column_stack([lags[lag] for lag in SAME_WEEKDAY_LAGS]))
    out["roll7_lag7"] = _row_nanmean(np.column_stack([_lookup(served, targets, k) for k in ROLLING_LAGS]))

    ordered = served.sort_index()
    cumulative = ordered.cumsum().to_numpy()
    positions = ordered.index.searchsorted(targets - pd.Timedelta(days=MIN_LAG_DAYS), side="right")
    with np.errstate(invalid="ignore", divide="ignore"):
        out["item_mean_lag7"] = np.where(positions > 0, cumulative[np.maximum(positions - 1, 0)] / np.maximum(positions, 1), np.nan)

    out["typical_preparation"] = _row_nanmean(np.column_stack([_lookup(prepared, targets, lag) for lag in SAME_WEEKDAY_LAGS]))
    out["expected_customers_sw_mean4"] = _row_nanmean(
        np.column_stack([_lookup(expected, targets, lag) for lag in SAME_WEEKDAY_LAGS])
    )
    return out


def build_training_frame(df: pd.DataFrame, origin: pd.Timestamp) -> pd.DataFrame:
    """Feature rows for every historical observation (target = served)."""
    frames = []
    for item, group in df.groupby("menu_item", sort=True):
        history = group.set_index("date").sort_index()
        targets = pd.DatetimeIndex(history.index)
        feats = lag_features(history, targets)
        feats["menu_item"] = item
        feats["served"] = history["served"].to_numpy()
        feats["expected_customers"] = history["expected_customers"].to_numpy()
        feats["is_holiday"] = history["is_holiday"].astype(int).to_numpy()
        feats["has_event"] = history["has_event"].astype(int).to_numpy()
        frames.append(feats)
    if not frames:
        return pd.DataFrame()
    out = pd.concat(frames).rename_axis("date").reset_index()
    return _add_calendar(out, origin)


def build_future_frame(
    df: pd.DataFrame,
    targets: list[pd.Timestamp],
    future_inputs: dict[tuple[str | None, pd.Timestamp], dict],
    origin: pd.Timestamp,
) -> pd.DataFrame:
    """Feature rows for future dates, using only observed history."""
    frames = []
    index = pd.DatetimeIndex(targets)
    for item, group in df.groupby("menu_item", sort=True):
        history = group.set_index("date").sort_index()
        feats = lag_features(history, index)
        feats["menu_item"] = item
        expected, holiday, event = [], [], []
        for t, fallback in zip(index, feats["expected_customers_sw_mean4"].to_numpy()):
            info = future_inputs.get((item.lower(), t)) or future_inputs.get((None, t)) or {}
            expected.append(info.get("expected_customers") if info.get("expected_customers") is not None else fallback)
            holiday.append(int(bool(info.get("is_holiday", False))))
            event.append(int(bool((info.get("special_event") or "").strip())))
        feats["expected_customers"] = np.asarray(expected, dtype=float)
        feats["is_holiday"] = holiday
        feats["has_event"] = event
        frames.append(feats)
    if not frames:
        return pd.DataFrame()
    out = pd.concat(frames).rename_axis("date").reset_index()
    return _add_calendar(out, origin)


def _add_calendar(frame: pd.DataFrame, origin: pd.Timestamp) -> pd.DataFrame:
    frame["weekday"] = frame["date"].dt.isocalendar().day.astype(int).astype(str)
    frame["trend"] = (frame["date"] - origin).dt.days.astype(float) / 365.0
    return frame


def feature_columns(use_expected_customers: bool) -> tuple[list[str], list[str]]:
    numeric = LAG_FEATURES + CONTEXT_FEATURES + (["expected_customers"] if use_expected_customers else [])
    return numeric, list(CATEGORICAL_FEATURES)
