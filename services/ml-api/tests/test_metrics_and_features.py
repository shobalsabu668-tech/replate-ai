from __future__ import annotations

import math

import pandas as pd
import pytest

from app.services import metrics
from app.services.features import build_training_frame, lag_features, observations_frame
from tests.conftest import make_series


class TestMetrics:
    def test_known_values(self):
        assert metrics.mae([10, 20, 30], [12, 18, 33]) == pytest.approx(7 / 3)
        assert metrics.rmse([10, 20, 30], [12, 18, 33]) == pytest.approx(math.sqrt(17 / 3))
        assert metrics.wape([10, 20, 30], [12, 18, 33]) == pytest.approx(7 / 60)

    def test_wape_undefined_for_zero_demand(self):
        assert metrics.wape([0, 0, 0], [1, 2, 3]) is None
        assert metrics.mae([0, 0], [1, 3]) == 2

    def test_empty(self):
        assert metrics.evaluate([], []) == {"mae": None, "rmse": None, "wape": None, "n": 0}


class TestFeatures:
    def test_features_only_use_data_at_least_seven_days_old(self):
        """Changing any observation within 6 days of t must not change t's features."""
        rows = make_series(60)
        df = observations_frame(rows)
        target = pd.Timestamp("2026-07-20")
        history = df.set_index("date")
        before = lag_features(history, pd.DatetimeIndex([target]))

        tampered = df.copy()
        recent = (tampered["date"] > target - pd.Timedelta(days=7)) & (tampered["date"] <= target + pd.Timedelta(days=30))
        tampered.loc[recent, "served"] = 9999.0
        after = lag_features(tampered.set_index("date"), pd.DatetimeIndex([target]))
        pd.testing.assert_frame_equal(before, after)

    def test_same_weekday_mean_and_lags(self):
        rows = make_series(35)
        df = observations_frame(rows)
        target = pd.Timestamp("2026-07-05")  # 34 days after start
        feats = lag_features(df.set_index("date"), pd.DatetimeIndex([target])).iloc[0]
        served = df.set_index("date")["served"]
        expected = served.reindex([target - pd.Timedelta(days=k) for k in (7, 14, 21, 28)]).mean()
        assert feats["sw_mean4"] == pytest.approx(expected)
        assert feats["lag_7"] == served[target - pd.Timedelta(days=7)]

    def test_first_week_has_no_lag_features(self):
        frame = build_training_frame(observations_frame(make_series(10)), pd.Timestamp("2026-06-01"))
        assert frame.loc[frame["date"] < pd.Timestamp("2026-06-08"), "sw_mean4"].isna().all()
        assert frame.loc[frame["date"] >= pd.Timestamp("2026-06-08"), "sw_mean4"].notna().all()

    def test_duplicates_keep_last(self):
        rows = make_series(2) + [{**make_series(1)[0], "quantity_served": 1.0, "quantity_prepared": 2.0}]
        df = observations_frame(rows)
        assert len(df) == 2
        assert df.loc[df["date"] == pd.Timestamp("2026-06-01"), "served"].item() == 1.0
