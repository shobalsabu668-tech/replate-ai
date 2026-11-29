"""Run the walk-forward backtest of Predict AI on a demand CSV.

Usage (from the repository root):
  npm run ml:backtest
  npm run ml:backtest -- --csv path/to/history.csv --service-level 0.9 --json out.json

The CSV uses the web app's import template columns (date, menu_item,
quantity_prepared, quantity_served, unit, and optionally expected_customers,
is_holiday, special_event). The default is the synthetic demo dataset, and the
report says so.
"""

from __future__ import annotations

import argparse
import csv
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from app.services.backtest import BacktestConfig, run_backtest, to_markdown  # noqa: E402

sys.path.insert(0, str(ROOT / "scripts"))
import generate_synthetic_data  # noqa: E402

DEFAULT_CSV = ROOT / "data" / "synthetic_demand.csv"


def load_csv(path: Path) -> list[dict]:
    with path.open(encoding="utf-8") as fh:
        rows = list(csv.DictReader(fh))
    out = []
    for r in rows:
        expected = (r.get("expected_customers") or "").strip()
        out.append({
            "date": r["date"],
            "menu_item": r["menu_item"],
            "quantity_prepared": float(r["quantity_prepared"]),
            "quantity_served": float(r["quantity_served"]),
            "unit": r["unit"],
            "expected_customers": int(float(expected)) if expected else None,
            "is_holiday": (r.get("is_holiday") or "").strip().lower() in {"true", "1", "yes"},
            "special_event": (r.get("special_event") or "").strip() or None,
        })
    return out


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--csv", type=Path, default=DEFAULT_CSV)
    parser.add_argument("--service-level", type=float, default=0.8)
    parser.add_argument("--horizon", type=int, default=7)
    parser.add_argument("--step", type=int, default=7)
    parser.add_argument("--min-history", type=int, default=56)
    parser.add_argument("--json", type=Path, help="Also write the full result as JSON")
    args = parser.parse_args()
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")  # the report uses × and − on Windows consoles too

    synthetic = args.csv.resolve() == DEFAULT_CSV.resolve()
    observations = load_csv(args.csv)
    truth = None
    if synthetic:
        # The generator is deterministic; only use its true demand if it still reproduces the CSV.
        generated = generate_synthetic_data.generate()
        if [(r["date"], r["menu_item"], float(r["quantity_served"])) for r in generated] == [
            (o["date"], o["menu_item"], o["quantity_served"]) for o in observations
        ]:
            truth = generate_synthetic_data.true_demand()
        else:
            print("Note: the synthetic CSV no longer matches the generator, so true demand is not used.\n")
    result = run_backtest(
        observations,
        BacktestConfig(horizon_days=args.horizon, step_days=args.step, min_history_days=args.min_history, service_level=args.service_level),
        truth=truth,
    )
    print(to_markdown(result, synthetic=synthetic))
    if args.json:
        args.json.write_text(json.dumps(result, indent=2, default=str), encoding="utf-8")
        print(f"\nFull result written to {args.json}")


if __name__ == "__main__":
    main()
