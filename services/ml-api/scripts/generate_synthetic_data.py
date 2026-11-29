"""Generate the SYNTHETIC demo demand dataset.

This data is invented for demonstration only. It does not describe any real
organisation and must never be presented as real business performance.

Writes the same CSV to:
  services/ml-api/data/synthetic_demand.csv
  apps/web/data/synthetic_demand.csv   (used by the web app's "load demo data" action and seed)

The demo seed shifts the dates so the series ends "yesterday".
"""

from __future__ import annotations

import csv
from datetime import date, timedelta
from pathlib import Path

import numpy as np

SEED = 20261125
DAYS = 126  # 18 weeks
END = date(2026, 11, 24)

# (menu item, category, unit, base daily demand, weekday factors Mon..Sun)
ITEMS = [
    ("Vegetable biryani", "prepared_meals", "portions", 120, [0.92, 0.95, 1.0, 1.05, 1.25, 1.08, 0.7]),
    ("Chicken curry", "prepared_meals", "portions", 90, [0.95, 0.98, 1.0, 1.04, 1.2, 1.1, 0.75]),
    ("Lentil soup", "prepared_meals", "kg", 18, [1.1, 1.05, 1.0, 1.0, 0.9, 0.8, 0.85]),
    ("Sourdough bread", "bakery", "kg", 14, [1.0, 1.0, 1.0, 1.05, 1.15, 1.3, 0.9]),
    ("Fruit salad cups", "fruits", "portions", 60, [0.85, 0.9, 0.95, 1.0, 1.1, 1.35, 1.2]),
]
CUSTOMER_WEEKDAY = [0.95, 0.97, 1.0, 1.03, 1.18, 1.1, 0.78]


def simulate() -> list[tuple[dict, float]]:
    """Every CSV row together with that day's uncensored demand in the item's unit.

    Recorded "served" is capped by what was prepared, so on sell-out days true
    demand is higher. Only synthetic data lets a backtest see the difference.
    """
    rng = np.random.default_rng(SEED)
    start = END - timedelta(days=DAYS - 1)
    holidays = {start + timedelta(days=d) for d in (17, 52, 88, 113)}
    events = {start + timedelta(days=int(d)): "Campus open day" for d in rng.choice(np.arange(10, DAYS), size=6, replace=False)}
    rows: list[tuple[dict, float]] = []
    history: dict[str, dict[date, float]] = {item[0]: {} for item in ITEMS}

    for offset in range(DAYS):
        day = start + timedelta(days=offset)
        wd = day.weekday()
        trend = 1 + 0.0012 * offset
        expected = 600 * CUSTOMER_WEEKDAY[wd] * trend
        if day in holidays:
            expected *= 0.55
        if day in events:
            expected *= 1.35
        actual_customers = expected * rng.lognormal(0, 0.06)

        for name, category, unit, base, factors in ITEMS:
            demand = base * factors[wd] * trend * (actual_customers / (600 * CUSTOMER_WEEKDAY[wd] * trend))
            demand *= rng.lognormal(0, 0.08)
            # Staff habit: last week's same-day demand + 18 % "just in case".
            last_week = history[name].get(day - timedelta(days=7))
            prepared = (last_week if last_week is not None else base * factors[wd]) * 1.18
            if day in events:
                prepared *= 1.1  # staff anticipate events, imperfectly
            if unit == "portions":
                prepared = float(round(prepared))
                true_demand = float(round(demand))
                served = float(min(true_demand, prepared))
            else:
                prepared = round(prepared, 1)
                true_demand = round(demand, 1)
                served = round(min(demand, prepared), 1)
            discarded = round((prepared - served) * 0.85, 1)
            history[name][day] = served
            rows.append(({
                "date": day.isoformat(),
                "menu_item": name,
                "quantity_prepared": prepared,
                "quantity_served": served,
                "unit": unit,
                "weekday": day.strftime("%A").lower(),
                "food_category": category,
                "quantity_discarded": discarded,
                "expected_customers": int(round(expected)),
                "actual_customers": int(round(actual_customers)),
                "special_event": events.get(day, ""),
                "is_holiday": "true" if day in holidays else "false",
            }, true_demand))
    return rows


def generate() -> list[dict]:
    return [row for row, _ in simulate()]


def true_demand() -> dict[tuple[str, str], float]:
    """Uncensored demand per (menu item, ISO date). Known only because the data is synthetic."""
    return {(row["menu_item"], row["date"]): demand for row, demand in simulate()}


def main() -> None:
    rows = generate()
    root = Path(__file__).resolve().parents[3]
    targets = [root / "services" / "ml-api" / "data" / "synthetic_demand.csv", root / "apps" / "web" / "data" / "synthetic_demand.csv"]
    for target in targets:
        target.parent.mkdir(parents=True, exist_ok=True)
        with target.open("w", newline="", encoding="utf-8") as fh:
            writer = csv.DictWriter(fh, fieldnames=list(rows[0].keys()))
            writer.writeheader()
            writer.writerows(rows)
        print(f"wrote {len(rows)} synthetic rows -> {target.relative_to(root)}")


if __name__ == "__main__":
    main()
