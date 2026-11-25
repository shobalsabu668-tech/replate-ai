from __future__ import annotations

from datetime import date

import pytest
from fastapi.testclient import TestClient

from app.config import settings
from app.main import app
from app.schemas import ForecastRequest
from app.services import forecasting
from tests.conftest import make_series

client = TestClient(app)


def request_for(observations: list[dict], **overrides) -> ForecastRequest:
    return ForecastRequest(organization_id="org-test", observations=observations, horizon_days=7, **overrides)


class TestPolicy:
    def test_insufficient_history_reports_no_accuracy(self):
        model = forecasting.train(request_for(make_series(20)))
        assert model.evaluation["status"] == "insufficient_data"
        assert model.evaluation["candidates"] == []
        assert model.algorithm == "historical_average"
        result = forecasting.forecast(model, request_for(make_series(20)))
        assert len(result["forecasts"]) == 7
        assert all(p["lower_bound"] is None for p in result["forecasts"])
        assert result["interval"] is None

    def test_moderate_history_evaluates_baseline_only(self):
        model = forecasting.train(request_for(make_series(40)))  # 33 feature-ready days
        assert model.evaluation["status"] == "baseline_only"
        assert [c["algorithm"] for c in model.evaluation["candidates"]] == ["historical_average"]
        assert model.pipeline is None

    def test_time_ordered_split_without_overlap(self, synthetic_observations):
        model = forecasting.train(request_for(synthetic_observations))
        ev = model.evaluation
        assert ev["status"] == "evaluated"
        assert ev["train_end"] < ev["test_start"]
        assert {c["algorithm"] for c in ev["candidates"]} == {"historical_average", "linear_regression", "random_forest"}
        for c in ev["candidates"]:
            assert c["mae"] is not None and c["mae"] >= 0
            assert c["rmse"] >= c["mae"]
            assert c["n"] == ev["test_rows"]

    def test_ml_selected_only_when_it_beats_the_baseline(self, synthetic_observations):
        model = forecasting.train(request_for(synthetic_observations))
        by_algo = {c["algorithm"]: c for c in model.evaluation["candidates"]}
        selected = model.evaluation["selected_algorithm"]
        if selected != "historical_average":
            assert by_algo[selected]["mae"] <= by_algo["historical_average"]["mae"] * 0.99
        else:
            best_ml = min(by_algo[a]["mae"] for a in ("linear_regression", "random_forest"))
            assert best_ml > by_algo["historical_average"]["mae"] * 0.99

    def test_forecasts_and_recommendations(self, synthetic_observations):
        req = request_for(synthetic_observations, service_level=0.8)
        model = forecasting.train(req)
        result = forecasting.forecast(model, req)
        items = {o["menu_item"] for o in synthetic_observations}
        assert len(result["forecasts"]) == 7 * len(items)
        for p in result["forecasts"]:
            assert p["predicted_demand"] >= 0
            assert p["recommended_preparation"] >= p["predicted_demand"] - 1e-6
            if p["lower_bound"] is not None:
                assert p["lower_bound"] <= p["upper_bound"]
            if p["unit"] == "portions":
                assert float(p["recommended_preparation"]).is_integer()
        assert result["interval"] is not None
        assert result["interval"]["service_level"] == 0.8

    def test_higher_service_level_never_lowers_recommendations(self, synthetic_observations):
        model = forecasting.train(request_for(synthetic_observations))
        low = forecasting.forecast(model, request_for(synthetic_observations, service_level=0.6))["forecasts"]
        high = forecasting.forecast(model, request_for(synthetic_observations, service_level=0.95))["forecasts"]
        for a, b in zip(low, high):
            assert b["recommended_preparation"] >= a["recommended_preparation"]

    def test_mixed_units_are_excluded(self):
        rows = make_series(30, item="Rice", unit="kg") + [{**make_series(1, item="Rice")[0], "date": "2026-07-15"}]
        model = forecasting.train(request_for(rows + make_series(30)))
        assert model.excluded_items == ["Rice"]

    def test_fingerprint_is_order_independent(self, synthetic_observations):
        a = forecasting.fingerprint(request_for(synthetic_observations))
        b = forecasting.fingerprint(request_for(list(reversed(synthetic_observations))))
        assert a == b


class TestApi:
    def test_health(self):
        response = client.get("/health")
        assert response.status_code == 200
        assert response.json()["status"] == "ok"

    def test_validation_errors_are_422(self):
        response = client.post("/v1/forecasts/run", json={"organization_id": "x", "observations": [{"date": "bad"}]})
        assert response.status_code == 422
        assert response.json()["detail"] == "Invalid request"

    def test_rejects_path_traversal_in_organization_id(self, synthetic_observations):
        response = client.post("/v1/forecasts/run", json={"organization_id": "../etc", "observations": synthetic_observations[:5]})
        assert response.status_code == 422

    def test_run_then_load_from_cache(self, synthetic_observations):
        payload = {"organization_id": "org-cache", "observations": synthetic_observations, "horizon_days": 3}
        first = client.post("/v1/forecasts/run", json=payload)
        assert first.status_code == 200, first.text
        body = first.json()
        assert body["model_source"] == "trained"
        assert body["evaluation"]["status"] == "evaluated"
        assert len(body["backtest"]) > 0
        assert body["dataset"]["start"] < body["dataset"]["end"]
        second = client.post("/v1/forecasts/run", json=payload)
        assert second.json()["model_source"] == "loaded_from_cache"
        assert second.json()["model_version"] == body["model_version"]

    def test_api_key_enforced_when_configured(self, monkeypatch, synthetic_observations):
        from dataclasses import replace

        from app import api

        monkeypatch.setattr(api, "settings", replace(settings, api_key="secret-key"))
        payload = {"organization_id": "org-auth", "observations": synthetic_observations[:10]}
        assert client.post("/v1/forecasts/run", json=payload).status_code == 401
        assert client.post("/v1/forecasts/run", json=payload, headers={"X-API-Key": "wrong"}).status_code == 401
        ok = client.post("/v1/forecasts/run", json=payload, headers={"X-API-Key": "secret-key"})
        assert ok.status_code == 200


@pytest.mark.parametrize("horizon", [1, 7])
def test_horizon_respected(horizon):
    req = ForecastRequest(organization_id="h", observations=make_series(50), horizon_days=horizon, origin_date=date(2026, 7, 20))
    result = forecasting.forecast(forecasting.train(req), req)
    assert len(result["forecasts"]) == horizon
    assert min(p["date"] for p in result["forecasts"]) == date(2026, 7, 21)
