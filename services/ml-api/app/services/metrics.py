"""Forecast evaluation metrics (mirrors apps/web/lib/domain/forecast/metrics.ts).

MAE  = mean |y - y_hat|
RMSE = sqrt(mean (y - y_hat)^2)
WAPE = sum |y - y_hat| / sum |y|  -> None when total actual demand is 0 (undefined)
"""

from __future__ import annotations

import math
from collections.abc import Sequence

import numpy as np


def mae(actual: Sequence[float], predicted: Sequence[float]) -> float | None:
    a, p = np.asarray(actual, dtype=float), np.asarray(predicted, dtype=float)
    if a.size == 0:
        return None
    return float(np.mean(np.abs(a - p)))


def rmse(actual: Sequence[float], predicted: Sequence[float]) -> float | None:
    a, p = np.asarray(actual, dtype=float), np.asarray(predicted, dtype=float)
    if a.size == 0:
        return None
    return float(math.sqrt(np.mean((a - p) ** 2)))


def wape(actual: Sequence[float], predicted: Sequence[float]) -> float | None:
    a, p = np.asarray(actual, dtype=float), np.asarray(predicted, dtype=float)
    if a.size == 0:
        return None
    denominator = float(np.sum(np.abs(a)))
    if denominator == 0.0:
        return None
    return float(np.sum(np.abs(a - p)) / denominator)


def evaluate(actual: Sequence[float], predicted: Sequence[float]) -> dict[str, float | int | None]:
    return {"mae": mae(actual, predicted), "rmse": rmse(actual, predicted), "wape": wape(actual, predicted), "n": len(actual)}
