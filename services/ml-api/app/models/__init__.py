"""Model definitions: a transparent baseline and two scikit-learn regressors."""

from __future__ import annotations

import numpy as np
import pandas as pd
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


ML_FACTORIES = {
    "linear_regression": make_linear_regression,
    "random_forest": make_random_forest,
}
