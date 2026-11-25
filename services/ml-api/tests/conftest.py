from __future__ import annotations

import csv
import sys
from datetime import date, timedelta
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


@pytest.fixture(autouse=True)
def isolated_model_store(tmp_path, monkeypatch):
    """Each test gets its own empty model store and no API key, independent of a local .env.

    Tests that exercise authentication set the key explicitly.
    """
    from dataclasses import replace

    from app import api

    monkeypatch.setattr(api.store, "root", tmp_path / "models")
    monkeypatch.setattr(api, "settings", replace(api.settings, api_key=None))
    yield


@pytest.fixture
def synthetic_observations() -> list[dict]:
    with (ROOT / "data" / "synthetic_demand.csv").open(encoding="utf-8") as fh:
        rows = list(csv.DictReader(fh))
    return [
        {
            "date": r["date"],
            "menu_item": r["menu_item"],
            "quantity_prepared": float(r["quantity_prepared"]),
            "quantity_served": float(r["quantity_served"]),
            "unit": r["unit"],
            "expected_customers": int(r["expected_customers"]) if r["expected_customers"] else None,
            "is_holiday": r["is_holiday"] == "true",
            "special_event": r["special_event"] or None,
        }
        for r in rows
    ]


def make_series(days: int, item: str = "Soup", unit: str = "portions", start: date = date(2026, 6, 1)) -> list[dict]:
    """Deterministic weekly-seasonal series."""
    out = []
    for i in range(days):
        d = start + timedelta(days=i)
        served = 40 + 10 * (d.weekday() == 4) + (i % 3)
        out.append({"date": d.isoformat(), "menu_item": item, "quantity_prepared": served + 8, "quantity_served": served, "unit": unit})
    return out
