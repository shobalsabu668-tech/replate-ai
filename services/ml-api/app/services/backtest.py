"""Walk-forward (rolling-origin) backtest of the whole Predict AI pipeline.

At each origin date ``o`` (weekly by default) the production pipeline is run
exactly as the web app runs it: ``train()`` sees only observations dated ``o``
or earlier (it does its own time-ordered holdout and model selection), then
``forecast()`` predicts ``o + 1`` … ``o + horizon`` with no future inputs. The
forecasts are then compared with what was actually served on those days.

Two questions are answered:

* **Accuracy:** walk-forward MAE / RMSE / WAPE of the selected model, next to
  the transparent baseline forecast from the same origins.
* **Kitchen outcome:** if the kitchen had prepared the *recommended* quantity
  instead of what it actually prepared, how much overproduction (prepared −
  served) would there have been, and on what share of item-days would the
  recommendation have covered recorded demand?

Recorded demand is ``quantity_served``, which is censored: on days the kitchen
ran out, true demand was higher. Those item-days are counted and reported, and
coverage on them is an upper bound. That comparison also flatters the kitchen's
own preparation, which can never fall short of demand it capped itself. When
the true (uncensored) demand is known, which is only possible for synthetic
data, pass it as ``truth`` and both preparation policies are also scored
against it: overproduction, sell-out rate and unmet demand.
"""

from __future__ import annotations

from dataclasses import dataclass, replace
from datetime import date, timedelta

from app.schemas import ForecastRequest, Observation
from app.services import metrics
from app.services.forecasting import forecast, train


@dataclass(frozen=True)
class BacktestConfig:
    horizon_days: int = 7
    step_days: int = 7
    # The first origin needs enough history for the ML candidates to be trained
    # and compared (42 feature-ready days after the first week, plus margin).
    min_history_days: int = 56
    service_level: float = 0.8
    # Keep only the most recent N origins (None = all).
    max_origins: int | None = None


def _origins(dates: list[date], cfg: BacktestConfig) -> list[date]:
    first, last = dates[0], dates[-1]
    origin = first + timedelta(days=cfg.min_history_days - 1)
    out: list[date] = []
    while origin + timedelta(days=cfg.horizon_days) <= last:
        out.append(origin)
        origin += timedelta(days=cfg.step_days)
    if cfg.max_origins is not None:
        out = out[-cfg.max_origins:]
    return out


def _share(flags: list[bool]) -> float | None:
    return sum(flags) / len(flags) if flags else None


def _against_truth(rows: list[dict], key: str) -> dict:
    """One preparation policy scored against true demand."""
    return {
        "overproduction": round(sum(max(0.0, r[key] - r["true_demand"]) for r in rows), 3),
        "unmet_demand": round(sum(max(0.0, r["true_demand"] - r[key]) for r in rows), 3),
        "sell_out_rate": _share([r[key] < r["true_demand"] - 1e-9 for r in rows]),
    }


def _outcome(rows: list[dict]) -> dict:
    """Overproduction and coverage for one group of item-days (one unit)."""
    habit_over = sum(max(0.0, r["prepared"] - r["served"]) for r in rows)
    rec_over = sum(max(0.0, r["recommended"] - r["served"]) for r in rows)
    truth_rows = [r for r in rows if r.get("true_demand") is not None]
    truth = None
    if truth_rows and len(truth_rows) == len(rows):
        truth = {
            "true_demand": round(sum(r["true_demand"] for r in rows), 3),
            "as_prepared": _against_truth(rows, "prepared"),
            "recommended": _against_truth(rows, "recommended"),
        }
    return {
        "item_days": len(rows),
        "served": round(sum(r["served"] for r in rows), 3),
        "prepared_actual": round(sum(r["prepared"] for r in rows), 3),
        "prepared_recommended": round(sum(r["recommended"] for r in rows), 3),
        "overproduction_actual": round(habit_over, 3),
        "overproduction_recommended": round(rec_over, 3),
        "overproduction_reduction": None if habit_over == 0 else round(1 - rec_over / habit_over, 4),
        "shortfall_recommended": round(sum(max(0.0, r["served"] - r["recommended"]) for r in rows), 3),
        "coverage_recommended": _share([r["recommended"] >= r["served"] - 1e-9 for r in rows]),
        "censored_item_days": sum(1 for r in rows if r["served"] >= r["prepared"] - 1e-9),
        "against_true_demand": truth,
    }


def run_backtest(
    observations: list[dict],
    config: BacktestConfig | None = None,
    truth: dict[tuple[str, str], float] | None = None,
) -> dict:
    """``truth`` maps (menu item, ISO date) to uncensored demand; synthetic data only."""
    cfg = config or BacktestConfig()
    truth_by_key = {(item.lower(), d): v for (item, d), v in (truth or {}).items()}
    parsed: list[Observation] = ForecastRequest(organization_id="backtest", observations=observations).observations
    actual = {(o.menu_item.lower(), o.date): o for o in parsed}
    dates = sorted({o.date for o in parsed})
    origins = _origins(dates, cfg)
    if not origins:
        raise ValueError(
            f"A walk-forward backtest needs at least {cfg.min_history_days + cfg.horizon_days} days of history "
            f"(have {(dates[-1] - dates[0]).days + 1})."
        )

    records: list[dict] = []
    per_origin: list[dict] = []
    for origin in origins:
        history = [o.model_dump() for o in parsed if o.date <= origin]
        request = ForecastRequest(
            organization_id="backtest",
            observations=history,
            horizon_days=cfg.horizon_days,
            origin_date=origin,
            service_level=cfg.service_level,
        )
        model = train(request)
        selected = forecast(model, request)
        # The baseline's forecast from the same origin, for comparison.
        baseline = forecast(replace(model, pipeline=None), request) if model.pipeline is not None else selected
        baseline_by_key = {(p["menu_item"].lower(), p["date"]): p["predicted_demand"] for p in baseline["forecasts"]}
        n = 0
        for p in selected["forecasts"]:
            key = (p["menu_item"].lower(), p["date"])
            obs = actual.get(key)
            if obs is None:
                continue
            records.append({
                "origin": origin,
                "date": p["date"],
                "menu_item": p["menu_item"],
                "unit": p["unit"],
                "served": float(obs.quantity_served),
                "prepared": float(obs.quantity_prepared),
                "predicted": float(p["predicted_demand"]),
                "baseline": float(baseline_by_key.get(key, p["predicted_demand"])),
                "recommended": float(p["recommended_preparation"]),
                "lower": p["lower_bound"],
                "upper": p["upper_bound"],
                "true_demand": truth_by_key.get((key[0], p["date"].isoformat())),
            })
            n += 1
        per_origin.append({
            "origin": origin.isoformat(),
            "training_rows": len(history),
            "selected_algorithm": model.algorithm,
            "evaluation_status": model.evaluation["status"],
            "item_days": n,
        })

    served = [r["served"] for r in records]
    with_interval = [r for r in records if r["lower"] is not None and r["upper"] is not None]
    by_item = []
    for item in sorted({r["menu_item"] for r in records}):
        rows = [r for r in records if r["menu_item"] == item]
        a = [r["served"] for r in rows]
        by_item.append({
            "menu_item": item,
            "unit": rows[0]["unit"],
            "wape_selected": metrics.wape(a, [r["predicted"] for r in rows]),
            "wape_baseline": metrics.wape(a, [r["baseline"] for r in rows]),
            **_outcome(rows),
        })

    return {
        "config": {
            "horizon_days": cfg.horizon_days,
            "step_days": cfg.step_days,
            "min_history_days": cfg.min_history_days,
            "service_level": cfg.service_level,
        },
        "data_start": dates[0].isoformat(),
        "data_end": dates[-1].isoformat(),
        "origins": per_origin,
        "item_days": len(records),
        "accuracy": {
            "selected": metrics.evaluate(served, [r["predicted"] for r in records]),
            "baseline": metrics.evaluate(served, [r["baseline"] for r in records]),
        },
        "interval_80_coverage": _share([r["lower"] <= r["served"] <= r["upper"] for r in with_interval]),
        "interval_item_days": len(with_interval),
        "by_unit": {unit: _outcome([r for r in records if r["unit"] == unit]) for unit in sorted({r["unit"] for r in records})},
        "by_item": by_item,
    }


def _pct(value: float | None, digits: int = 1) -> str:
    return "—" if value is None else f"{value * 100:.{digits}f}%"


def _num(value: float | None, digits: int = 2) -> str:
    return "—" if value is None else f"{value:,.{digits}f}"


def to_markdown(result: dict, synthetic: bool = True) -> str:
    cfg = result["config"]
    origins = result["origins"]
    picks: dict[str, int] = {}
    for o in origins:
        picks[o["selected_algorithm"]] = picks.get(o["selected_algorithm"], 0) + 1
    sel, base = result["accuracy"]["selected"], result["accuracy"]["baseline"]
    lines = [
        f"Walk-forward backtest: {len(origins)} weekly origins from {origins[0]['origin']} to {origins[-1]['origin']}, "
        f"{cfg['horizon_days']}-day horizon, service level {cfg['service_level']:.0%}, {result['item_days']} item-days "
        f"(data {result['data_start']} to {result['data_end']}).",
        "",
        "Model selected at each origin: " + ", ".join(f"{k.replace('_', ' ')} × {v}" for k, v in sorted(picks.items())) + ".",
        "",
        "| Forecast | MAE | RMSE | WAPE |",
        "| --- | --- | --- | --- |",
        f"| Selected model (as deployed) | {_num(sel['mae'])} | {_num(sel['rmse'])} | {_pct(sel['wape'])} |",
        f"| Historical average (baseline) | {_num(base['mae'])} | {_num(base['rmse'])} | {_pct(base['wape'])} |",
        "",
        f"80% range contained recorded demand on {_pct(result['interval_80_coverage'])} of {result['interval_item_days']} item-days.",
        "",
        "| Unit | Overproduction, as prepared | Overproduction, if recommendation followed | Change | Days recommendation covered demand | Shortfall vs recorded demand |",
        "| --- | --- | --- | --- | --- | --- |",
    ]
    for unit, o in result["by_unit"].items():
        change = None if o["overproduction_reduction"] is None else -o["overproduction_reduction"]
        lines.append(
            f"| {unit} | {_num(o['overproduction_actual'], 1)} | {_num(o['overproduction_recommended'], 1)} | "
            f"{'—' if change is None else f'{change * 100:+.0f}%'} | {_pct(o['coverage_recommended'], 0)} | {_num(o['shortfall_recommended'], 1)} |"
        )
    lines += [
        "",
        "| Menu item | Unit | WAPE (selected) | WAPE (baseline) | Overproduction change | Coverage |",
        "| --- | --- | --- | --- | --- | --- |",
    ]
    for i in result["by_item"]:
        change = None if i["overproduction_reduction"] is None else -i["overproduction_reduction"]
        lines.append(
            f"| {i['menu_item']} | {i['unit']} | {_pct(i['wape_selected'])} | {_pct(i['wape_baseline'])} | "
            f"{'—' if change is None else f'{change * 100:+.0f}%'} | {_pct(i['coverage_recommended'], 0)} |"
        )
    if all(o["against_true_demand"] for o in result["by_unit"].values()):
        lines += [
            "",
            "Against true demand (known only because the data is synthetic):",
            "",
            "| Unit | Policy | Overproduction | Days sold out | Unmet demand |",
            "| --- | --- | --- | --- | --- |",
        ]
        for unit, o in result["by_unit"].items():
            t = o["against_true_demand"]
            for label, k in (("As prepared (kitchen habit)", "as_prepared"), ("Recommended", "recommended")):
                lines.append(
                    f"| {unit} | {label} | {_num(t[k]['overproduction'], 1)} | {_pct(t[k]['sell_out_rate'], 0)} | {_num(t[k]['unmet_demand'], 1)} |"
                )
    censored = sum(o["censored_item_days"] for o in result["by_unit"].values())
    lines += [
        "",
        f"Recorded demand is quantity served. On {censored} item-days everything prepared was served, so true demand may "
        "have been higher and coverage on those days is an upper bound.",
    ]
    if synthetic:
        lines += ["", "**Synthetic data.** These figures show the pipeline works end to end; they are not evidence of real-world accuracy or impact."]
    return "\n".join(lines)
