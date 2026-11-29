"""Model definitions: a transparent baseline and two scikit-learn regressors."""

from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.base import BaseEstimator, RegressorMixin
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestRegressor
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LinearRegression
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

RANDOM_STATE = 42


def baseline_predict(frame: pd.DataFrame) -> np.ndarray:
    """Historical average: same-weekday mean over the last 4 weeks, else the item's mean ≥ 7 days earlier."""
    primary = frame["sw_mean4"].to_numpy(dtype=float)
    fallback = frame["item_mean_lag7"].to_numpy(dtype=float)
    return np.where(np.isnan(primary), fallback, primary)


def _preprocessor(numeric: list[str], categorical: list[str]) -> ColumnTransformer:
    return ColumnTransformer(
        [
            ("num", Pipeline([("impute", SimpleImputer(strategy="median")), ("scale", StandardScaler())]), numeric),
            ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), categorical),
        ]
    )


def make_linear_regression(numeric: list[str], categorical: list[str]) -> Pipeline:
    return Pipeline([("prep", _preprocessor(numeric, categorical)), ("model", LinearRegression())])


def make_random_forest(numeric: list[str], categorical: list[str]) -> Pipeline:
    return Pipeline(
        [
            ("prep", _preprocessor(numeric, categorical)),
            (
                "model",
                RandomForestRegressor(
                    n_estimators=200,
                    min_samples_leaf=2,
                    max_features=0.7,
                    random_state=RANDOM_STATE,
                    n_jobs=-1,
                ),
            ),
        ]
    )


# Lag features expressed in the item's own units; divided by the item's level.
SCALE_COLUMN = "item_mean_lag7"
SCALED_FEATURES = ("lag_7", "lag_14", "sw_mean4", "roll7_lag7", "item_mean_lag7")


class ScaleFreeRegressor(BaseEstimator, RegressorMixin):
    """Fits a pooled model on demand relative to each item's own level.

    One model serves every menu item, and items differ in scale (about 100
    portions of curry vs 15 kg of soup a day). Fitting raw quantities lets the
    large items dominate the loss, so the small ones were forecast worse than
    the baseline in the walk-forward backtest. Here the target and the lag
    features are divided by ``item_mean_lag7`` (the item's mean demand up to
    t − 7, so still leakage-free), the model learns shared weekday, trend and
    calendar effects as ratios, and predictions are multiplied back.
    """

    def __init__(self, inner: Pipeline):
        self.inner = inner

    @staticmethod
    def _scaled(frame: pd.DataFrame) -> tuple[pd.DataFrame, np.ndarray]:
        x = frame.copy()
        scale = x[SCALE_COLUMN].to_numpy(dtype=float)
        safe = np.where(np.isfinite(scale) & (scale > 0), scale, np.nan)
        for column in SCALED_FEATURES:
            x[column] = x[column].to_numpy(dtype=float) / safe
        return x, scale

    def fit(self, frame: pd.DataFrame, y: np.ndarray) -> ScaleFreeRegressor:
        x, scale = self._scaled(frame)
        usable = np.isfinite(scale) & (scale > 0)
        if not usable.any():
            raise ValueError("No rows with a positive item level to train on.")
        self.inner.fit(x[usable], np.asarray(y, dtype=float)[usable] / scale[usable])
        return self

    def predict(self, frame: pd.DataFrame) -> np.ndarray:
        x, scale = self._scaled(frame)
        usable = np.isfinite(scale) & (scale > 0)
        out = np.where(np.isfinite(scale), 0.0, np.nan)  # level 0 -> predict 0; unknown level -> no forecast
        if usable.any():
            out[usable] = self.inner.predict(x[usable]) * scale[usable]
        return out


def _scale_free(factory):
    def make(numeric: list[str], categorical: list[str]) -> ScaleFreeRegressor:
        return ScaleFreeRegressor(factory(numeric, categorical))

    return make


ML_FACTORIES = {
    "linear_regression": _scale_free(make_linear_regression),
    "random_forest": _scale_free(make_random_forest),
}
