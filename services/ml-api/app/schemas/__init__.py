"""Request and response schemas for the forecasting API."""

from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

Algorithm = Literal["historical_average", "linear_regression", "random_forest"]
Unit = Literal["kg", "portions"]


class Observation(BaseModel):
    """One historical day for one menu item. Demand = quantity served (or sold)."""

    model_config = ConfigDict(extra="forbid")

    date: date
    menu_item: str = Field(min_length=1, max_length=120)
    quantity_prepared: float = Field(ge=0, le=1_000_000)
    quantity_served: float = Field(ge=0, le=1_000_000)
    unit: Unit
    expected_customers: int | None = Field(default=None, ge=0, le=1_000_000)
    is_holiday: bool = False
    special_event: str | None = Field(default=None, max_length=120)

    @field_validator("menu_item")
    @classmethod
    def strip_item(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("menu_item must not be blank")
        return v


class FutureInput(BaseModel):
    """Optional known information about a forecast date (applies to all items when menu_item is null)."""

    model_config = ConfigDict(extra="forbid")

    date: date
    menu_item: str | None = Field(default=None, max_length=120)
    expected_customers: int | None = Field(default=None, ge=0, le=1_000_000)
    is_holiday: bool = False
    special_event: str | None = Field(default=None, max_length=120)


class ForecastRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    organization_id: str = Field(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9-]+$")
    observations: list[Observation] = Field(min_length=1)
    horizon_days: int = Field(default=7, ge=1, le=7)
    origin_date: date | None = None
    service_level: float = Field(default=0.8, ge=0.5, le=0.95)
    future_inputs: list[FutureInput] = Field(default_factory=list, max_length=500)
    is_synthetic: bool = False


class Candidate(BaseModel):
    algorithm: Algorithm
    mae: float | None
    rmse: float | None
    wape: float | None
    n: int


class Evaluation(BaseModel):
    status: Literal["evaluated", "baseline_only", "insufficient_data"]
    message: str
    train_rows: int
    test_rows: int
    train_start: date | None = None
    train_end: date | None = None
    test_start: date | None = None
    test_end: date | None = None
    candidates: list[Candidate]
    selected_algorithm: Algorithm
    selection_reason: str


class Interval(BaseModel):
    method: str
    lower_quantile: float
    upper_quantile: float
    n_residuals: int
    service_level: float
    buffer_by_item: dict[str, float]


class ForecastPoint(BaseModel):
    menu_item: str
    date: date
    unit: Unit
    predicted_demand: float
    lower_bound: float | None
    upper_bound: float | None
    recommended_preparation: float
    typical_preparation: float | None
    expected_surplus_if_typical: float | None


class BacktestPoint(BaseModel):
    menu_item: str
    date: date
    actual: float
    predicted: float


class HistoryPattern(BaseModel):
    menu_item: str
    unit: Unit
    days_observed: int
    weekday_mean: dict[int, float]  # ISO weekday 1 = Monday … 7 = Sunday


class DatasetSummary(BaseModel):
    rows: int
    menu_items: int
    start: date
    end: date
    excluded_items: list[str]


class ForecastResponse(BaseModel):
    model_version: str
    model_ref: str
    model_source: Literal["trained", "loaded_from_cache"]
    data_fingerprint: str
    trained_at: datetime
    engine: Literal["ml_service"] = "ml_service"
    is_synthetic: bool
    dataset: DatasetSummary
    evaluation: Evaluation
    interval: Interval | None
    forecasts: list[ForecastPoint]
    backtest: list[BacktestPoint]
    patterns: list[HistoryPattern]
    feature_spec: dict[str, object]
    warnings: list[str]
