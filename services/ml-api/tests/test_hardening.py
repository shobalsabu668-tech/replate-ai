"""Regression tests for the review fixes of 28 Nov 2026."""

from __future__ import annotations

import os
import subprocess
import sys
from datetime import date, timedelta

from app.schemas import ForecastRequest
from app.services import forecasting
from app.services.features import observations_frame
from tests.conftest import ROOT, make_series


def _import_app(env_overrides: dict[str, str]) -> subprocess.CompletedProcess:
    env = {**os.environ, **env_overrides}
    return subprocess.run(
        [sys.executable, "-c", "import app.main"], cwd=ROOT, env=env, capture_output=True, text=True, timeout=120
    )


class TestProductionRequiresApiKey:
    def test_refuses_to_start_without_a_key_in_production(self):
        result = _import_app({"ENVIRONMENT": "production", "ML_API_KEY": ""})
        assert result.returncode != 0
        assert "ML_API_KEY is not set" in result.stderr

    def test_starts_with_a_key_in_production(self):
        result = _import_app({"ENVIRONMENT": "production", "ML_API_KEY": "a-long-random-test-key"})
        assert result.returncode == 0, result.stderr


class TestMenuItemCase:
    def test_items_differing_only_in_case_form_one_series(self):
        frame = observations_frame(
            [
                {"date": "2026-06-01", "menu_item": "rice", "quantity_prepared": 10, "quantity_served": 8, "unit": "kg"},
                {"date": "2026-06-02", "menu_item": " Rice ", "quantity_prepared": 11, "quantity_served": 9, "unit": "kg"},
            ]
        )
        assert frame["menu_item"].unique().tolist() == ["Rice"]
        assert len(frame) == 2


class TestOriginWarning:
    def _request(self, observations: list[dict], origin: date, horizon: int) -> ForecastRequest:
        return ForecastRequest(organization_id="org-test", observations=observations, horizon_days=horizon, origin_date=origin)

    def test_no_warning_when_every_target_has_its_seven_day_lag(self):
        obs = make_series(60)
        last = date.fromisoformat(obs[-1]["date"])
        request = self._request(obs, last + timedelta(days=6), horizon=1)  # target = last + 7
        result = forecasting.forecast(forecasting.train(request), request)
        assert not any("7 days earlier" in w for w in result["warnings"])

    def test_warns_when_a_target_lacks_its_seven_day_lag(self):
        obs = make_series(60)
        last = date.fromisoformat(obs[-1]["date"])
        request = self._request(obs, last + timedelta(days=7), horizon=1)  # target = last + 8
        result = forecasting.forecast(forecasting.train(request), request)
        assert any("7 days earlier" in w for w in result["warnings"])
