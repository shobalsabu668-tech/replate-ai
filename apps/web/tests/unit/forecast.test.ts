import { describe, expect, it } from "vitest";
import { baselinePrediction, evaluateBaseline, forecastBaseline, type SeriesPoint } from "@/lib/domain/forecast/baseline";
import { CSV_TEMPLATE, parseDemandCsv, REQUIRED_COLUMNS } from "@/lib/domain/forecast/csv";
import { evaluateForecast, quantile } from "@/lib/domain/forecast/metrics";
import { addDays } from "@/lib/domain/time";

const TODAY = "2026-11-25";

describe("demand CSV validation", () => {
  it("accepts the downloadable template", () => {
    const result = parseDemandCsv(CSV_TEMPLATE, { today: TODAY });
    expect(result.errors).toEqual([]);
    expect(result.rows).toHaveLength(3);
    expect(result.stats.menuItems).toBe(2);
    expect(result.stats.dateStart).toBe("2026-10-05");
  });

  it("reports missing required columns", () => {
    const result = parseDemandCsv("date,menu_item\n2026-10-01,Soup", { today: TODAY });
    expect(result.missingColumns).toEqual(["quantity_prepared", "quantity_served", "unit"]);
    expect(result.rows).toHaveLength(0);
  });

  it("reports invalid rows with row numbers and columns", () => {
    const csv = [
      REQUIRED_COLUMNS.join(",") + ",weekday",
      "2026-10-01,Soup,10,12,kg,", // served > prepared
      "2026-13-01,Soup,10,5,kg,", // bad date
      "2026-10-02,Soup,10,5,litres,", // bad unit
      "2026-10-03,Soup,10,5,kg,friday", // weekday mismatch (Saturday)
      "2099-01-01,Soup,10,5,kg,", // future
      "2026-10-04,Soup,10,5,kg,", // valid
      "2026-10-04,soup,10,5,kg,", // duplicate (case-insensitive)
    ].join("\n");
    const result = parseDemandCsv(csv, { today: TODAY });
    expect(result.rows).toHaveLength(1);
    expect(result.stats.invalidRows).toBe(6);
    const byRow = (n: number) => result.errors.filter((e) => e.row === n).map((e) => e.column);
    expect(byRow(1)).toContain("quantity_served");
    expect(byRow(2)).toContain("date");
    expect(byRow(3)).toContain("unit");
    expect(byRow(4)).toContain("weekday");
    expect(byRow(5)).toContain("date");
    expect(result.errors.find((e) => e.row === 7)?.message).toMatch(/Duplicate of row 6/);
  });

  it("accepts common header aliases and counts missing optional values", () => {
    const csv = "Date,Item,Prepared,Sold,Unit,Category\n2026-10-01,Bread,5,4,kg,bakery\n2026-10-02,Bread,5,5,kg,";
    const result = parseDemandCsv(csv, { today: TODAY });
    expect(result.errors).toEqual([]);
    expect(result.rows[0]).toMatchObject({ menuItem: "Bread", quantityServed: 4, category: "bakery" });
    expect(result.stats.missingOptionalValues.food_category).toBe(1);
  });

  it("warns when one item mixes mass and portion units", () => {
    const csv = "date,menu_item,quantity_prepared,quantity_served,unit\n2026-10-01,Rice,5,4,kg\n2026-10-02,Rice,20,18,portions";
    const result = parseDemandCsv(csv, { today: TODAY });
    expect(result.warnings.map((w) => w.message).join(" ")).toMatch(/mixes mass and portion units/);
  });
});

describe("forecast metrics", () => {
  it("computes MAE, RMSE and WAPE", () => {
    const m = evaluateForecast([10, 20, 30], [12, 18, 33]);
    expect(m.mae).toBeCloseTo(7 / 3, 10);
    expect(m.rmse).toBeCloseTo(Math.sqrt((4 + 4 + 9) / 3), 10);
    expect(m.wape).toBeCloseTo(7 / 60, 10);
  });
  it("returns null WAPE when all actual demand is zero (undefined, not infinite)", () => {
    const m = evaluateForecast([0, 0], [1, 2]);
    expect(m.wape).toBeNull();
    expect(m.mae).toBe(1.5);
  });
  it("handles empty input", () => {
    expect(evaluateForecast([], [])).toEqual({ n: 0, mae: null, rmse: null, wape: null });
  });
  it("computes interpolated quantiles", () => {
    expect(quantile([1, 2, 3, 4], 0.5)).toBe(2.5);
    expect(quantile([], 0.5)).toBeNull();
  });
});

describe("fallback baseline", () => {
  function series(days: number, weekdayFactor = (wd: number) => (wd === 5 ? 2 : 1)): SeriesPoint[] {
    const start = "2026-08-03"; // Monday
    return Array.from({ length: days }, (_, i) => {
      const date = addDays(start, i);
      const wd = (i % 7) + 1;
      return { date, served: 20 * weekdayFactor(wd), prepared: 25 * weekdayFactor(wd) };
    });
  }

  it("uses the same weekday over the previous four weeks", () => {
    const s = series(35);
    const nextFriday = addDays("2026-08-03", 39); // Friday
    expect(baselinePrediction(s, nextFriday)).toBe(40);
    const nextMonday = addDays("2026-08-03", 35);
    expect(baselinePrediction(s, nextMonday)).toBe(20);
  });

  it("only uses history at least 7 days old (no leakage)", () => {
    const s = series(3);
    expect(baselinePrediction(s, addDays("2026-08-03", 3))).toBeNull();
  });

  it("evaluates on a held-out window and forecasts future dates", () => {
    const map = new Map([["Bread", series(56)]]);
    const evaluation = evaluateBaseline(map, 14);
    expect(evaluation.n).toBe(14);
    expect(evaluation.mae).toBe(0); // perfectly periodic series
    const forecasts = forecastBaseline(map, [addDays("2026-08-03", 56)]);
    expect(forecasts[0]).toMatchObject({ item: "Bread", predicted: 20, typicalPreparation: 25 });
  });
});
