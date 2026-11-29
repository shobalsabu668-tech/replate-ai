"""Walk-forward backtest, calibrated uncertainty, forecast-time scoring and the scale-free model."""

from __future__ import annotations

import sys
from dataclasses import replace
from datetime import date, timedelta

import numpy as np
import pandas as pd
import pytest

from app.models import ScaleFreeRegressor, make_linear_regression
from app.schemas import ForecastRequest
from app.services import backtest as bt
from app.services.forecasting import PIPELINE_VERSION, conformal_quantile, max_conformal_level, train
from app.services.store import ModelStore
from tests.conftest import ROOT, make_series


def test_conformal_quantile_uses_finite_sample_order_statistics():
    residuals = list(range(1, 20))  # n = 19
    assert conformal_quantile(residuals, 0.8, "upper") == 16  # ceil(20 · 0.8) = 16th smallest
    assert conformal_quantile(residuals, 0.1, "lower") == 2  # floor(20 · 0.1) = 2nd smallest
    assert conformal_quantile(residuals, 0.9, "upper") == 18
    # Too few residuals for the level: capped at the largest, which guarantees n / (n + 1).
    assert conformal_quantile([1, 2, 3, 4, 5], 0.95, "upper") == 5
    assert max_conformal_level(5) == pytest.approx(5 / 6)
    with pytest.raises(ValueError):
        conformal_quantile([], 0.8)


def test_conformal_buffer_keeps_its_coverage_where_a_plain_quantile_falls_short():
    rng = np.random.default_rng(7)
    n, trials, level = 20, 4000, 0.8
    cal = rng.normal(size=(trials, n))
    new = rng.normal(size=trials)
    conformal = np.array([conformal_quantile(row, level, "upper") for row in cal])
    plain = np.quantile(cal, level, axis=1)
    assert (new <= conformal).mean() >= level - 0.015
    assert (new <= plain).mean() < (new <= conformal).mean()


def _context_driven_series(days: int = 120) -> list[dict]:
    """Demand is exactly expected_customers / 10, and expected customers vary at random,
    so a model that sees the target day's expected customers looks perfect."""
    rng = np.random.default_rng(3)
    start = date(2026, 3, 2)
    out = []
    for i in range(days):
        expected = int(rng.integers(300, 900))
        out.append({
            "date": (start + timedelta(days=i)).isoformat(), "menu_item": "Soup", "unit": "portions",
            "quantity_prepared": expected / 10 + 5, "quantity_served": expected / 10, "expected_customers": expected,
        })
    return out


def test_held_out_days_are_scored_without_advance_knowledge_of_the_day():
    model = train(ForecastRequest(organization_id="org", observations=_context_driven_series()))
    assert model.use_expected_customers
    lr = next(c for c in model.evaluation["candidates"] if c["algorithm"] == "linear_regression")
    # With the test day's real expected customers, linear regression would be exact (MAE ≈ 0).
    # Forecasts never receive them, so the evaluation must not either.
    assert lr["mae"] > 2


def test_scale_free_model_treats_small_and_large_items_alike():
    rows = make_series(84, item="Curry", unit="portions") + [
        {**r, "menu_item": "Soup", "unit": "kg", "quantity_served": r["quantity_served"] / 10, "quantity_prepared": r["quantity_prepared"] / 10}
        for r in make_series(84, item="Soup", unit="kg")
    ]
    model = train(ForecastRequest(organization_id="org", observations=rows))
    pts = pd.DataFrame(model.backtest)
    wape = {
        item: (g["actual"] - g["predicted"]).abs().sum() / g["actual"].sum()
        for item, g in pts.groupby("menu_item")
    }
    # The same pattern at a tenth of the scale is forecast about as well, in relative terms.
    assert wape["Soup"] == pytest.approx(wape["Curry"], rel=0.1)


def test_scale_free_regressor_handles_missing_and_zero_levels():
    numeric = ["lag_7", "lag_14", "sw_mean4", "roll7_lag7", "item_mean_lag7"]
    frame = pd.DataFrame({c: [10.0, 12.0, 20.0, 22.0] for c in numeric} | {"weekday": ["1", "2", "1", "2"], "menu_item": ["a", "a", "b", "b"]})
    model = ScaleFreeRegressor(make_linear_regression(numeric, ["weekday", "menu_item"])).fit(frame, np.array([10.0, 12.0, 20.0, 22.0]))
    probe = frame.iloc[:3].copy()
    probe.loc[probe.index[1], "item_mean_lag7"] = 0.0
    probe.loc[probe.index[2], "item_mean_lag7"] = np.nan
    pred = model.predict(probe)
    assert np.isfinite(pred[0]) and pred[0] > 0
    assert pred[1] == 0.0  # an item whose demand has been zero is forecast at zero
    assert np.isnan(pred[2])  # no history -> no forecast (reported as stale)


def test_models_from_an_older_pipeline_are_retrained(tmp_path):
    store = ModelStore(tmp_path)
    model = train(ForecastRequest(organization_id="org", observations=make_series(70)))
    fp = "a" * 64
    store.save("org", fp, model)
    assert store.load("org", fp) is not None
    store.save("org", fp, replace(model, pipeline_version="1"))
    assert store.load("org", fp) is None
    assert PIPELINE_VERSION != "1"


@pytest.fixture
def synthetic_truth():
    sys.path.insert(0, str(ROOT / "scripts"))
    import generate_synthetic_data

    return generate_synthetic_data.true_demand()


def test_walk_forward_backtest_never_trains_on_the_future(synthetic_observations, synthetic_truth, monkeypatch):
    seen: list[tuple[date, date]] = []
    real_train = bt.train

    def spy(request):
        seen.append((request.origin_date, max(o.date for o in request.observations)))
        return real_train(request)

    monkeypatch.setattr(bt, "train", spy)
    result = bt.run_backtest(synthetic_observations, bt.BacktestConfig(max_origins=2), truth=synthetic_truth)
    assert len(seen) == 2
    assert all(latest <= origin for origin, latest in seen)
    assert [o["origin"] for o in result["origins"]] == [origin.isoformat() for origin, _ in seen]
    assert result["item_days"] == 2 * 7 * 5
    # Every forecast is for one of the 7 days after its origin, and each item-day is scored once.
    for o in result["origins"]:
        assert o["item_days"] == 35 and o["selected_algorithm"] in {"historical_average", "linear_regression", "random_forest"}

    sel, base = result["accuracy"]["selected"], result["accuracy"]["baseline"]
    assert sel["n"] == base["n"] == 70
    for unit in ("kg", "portions"):
        outcome = result["by_unit"][unit]
        truth = outcome["against_true_demand"]
        assert truth is not None
        # The kitchen's habit can never fall short of demand it capped itself...
        assert outcome["shortfall_recommended"] >= 0
        # ...but against true demand it does sell out.
        assert truth["as_prepared"]["sell_out_rate"] > 0
    assert "Synthetic data" in bt.to_markdown(result)


def test_backtest_without_truth_and_with_too_little_history(synthetic_observations):
    result = bt.run_backtest(synthetic_observations, bt.BacktestConfig(max_origins=1))
    assert all(o["against_true_demand"] is None for o in result["by_unit"].values())
    assert "Against true demand" not in bt.to_markdown(result)
    with pytest.raises(ValueError, match="at least 63 days"):
        bt.run_backtest(make_series(40), bt.BacktestConfig())


def test_higher_service_level_never_lowers_walk_forward_coverage(synthetic_observations):
    low = bt.run_backtest(synthetic_observations, bt.BacktestConfig(max_origins=2, service_level=0.6))
    high = bt.run_backtest(synthetic_observations, bt.BacktestConfig(max_origins=2, service_level=0.9))
    for unit in ("kg", "portions"):
        assert high["by_unit"][unit]["coverage_recommended"] >= low["by_unit"][unit]["coverage_recommended"]
        assert high["by_unit"][unit]["prepared_recommended"] >= low["by_unit"][unit]["prepared_recommended"]
