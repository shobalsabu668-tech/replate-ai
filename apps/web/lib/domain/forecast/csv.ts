import Papa from "papaparse";
import { FOOD_CATEGORY_VALUES, QUANTITY_UNIT_VALUES, type FoodCategory, type QuantityUnit } from "../constants";
import { isoWeekday } from "../time";

/**
 * Historical demand CSV import (Predict AI training data).
 *
 * Required columns: date, menu_item, quantity_prepared, quantity_served, unit
 * Optional columns: weekday, food_category, quantity_discarded, expected_customers,
 *                   actual_customers, special_event, is_holiday
 */
export const REQUIRED_COLUMNS = ["date", "menu_item", "quantity_prepared", "quantity_served", "unit"] as const;
export const OPTIONAL_COLUMNS = [
  "weekday",
  "food_category",
  "quantity_discarded",
  "expected_customers",
  "actual_customers",
  "special_event",
  "is_holiday",
] as const;
export const ALL_COLUMNS = [...REQUIRED_COLUMNS, ...OPTIONAL_COLUMNS] as const;

const HEADER_ALIASES: Record<string, string> = {
  day: "date",
  observed_on: "date",
  item: "menu_item",
  dish: "menu_item",
  category: "food_category",
  prepared: "quantity_prepared",
  qty_prepared: "quantity_prepared",
  served: "quantity_served",
  sold: "quantity_served",
  quantity_sold: "quantity_served",
  discarded: "quantity_discarded",
  wasted: "quantity_discarded",
  waste: "quantity_discarded",
  holiday: "is_holiday",
  event: "special_event",
  expected_covers: "expected_customers",
  actual_covers: "actual_customers",
};

const WEEKDAY_NAMES: Record<string, number> = {
  monday: 1, mon: 1, tuesday: 2, tue: 2, wednesday: 3, wed: 3, thursday: 4, thu: 4,
  friday: 5, fri: 5, saturday: 6, sat: 6, sunday: 7, sun: 7,
};

export const MAX_CSV_ROWS = 10_000;
export const MAX_CSV_BYTES = 2 * 1024 * 1024;

export interface DemandRow {
  observedOn: string;
  menuItem: string;
  category: FoodCategory | null;
  quantityPrepared: number;
  quantityServed: number;
  quantityDiscarded: number | null;
  unit: QuantityUnit;
  expectedCustomers: number | null;
  actualCustomers: number | null;
  specialEvent: string | null;
  isHoliday: boolean;
}

export interface CsvIssue {
  row: number; // 1-based data row number (header excluded); 0 for file-level issues
  column?: string;
  message: string;
}

export interface DemandCsvResult {
  rows: DemandRow[];
  errors: CsvIssue[];
  warnings: CsvIssue[];
  missingColumns: string[];
  unknownColumns: string[];
  stats: {
    totalRows: number;
    validRows: number;
    invalidRows: number;
    missingOptionalValues: Record<string, number>;
    dateStart: string | null;
    dateEnd: string | null;
    menuItems: number;
  };
}

function normaliseHeader(header: string): string {
  const key = header.trim().toLowerCase().replace(/[\s-]+/g, "_").replace(/[^a-z0-9_]/g, "");
  return HEADER_ALIASES[key] ?? key;
}

function parseNumber(raw: string | undefined): number | null | "invalid" {
  if (raw === undefined) return null;
  const trimmed = raw.trim();
  if (trimmed === "") return null;
  const n = Number(trimmed.replace(/,/g, ""));
  return Number.isFinite(n) ? n : "invalid";
}

function parseBoolean(raw: string | undefined): boolean | null | "invalid" {
  if (raw === undefined || raw.trim() === "") return null;
  const v = raw.trim().toLowerCase();
  if (["true", "1", "yes", "y"].includes(v)) return true;
  if (["false", "0", "no", "n"].includes(v)) return false;
  return "invalid";
}

function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export function parseDemandCsv(text: string, options: { today: string; maxRows?: number }): DemandCsvResult {
  const maxRows = options.maxRows ?? MAX_CSV_ROWS;
  const result: DemandCsvResult = {
    rows: [],
    errors: [],
    warnings: [],
    missingColumns: [],
    unknownColumns: [],
    stats: {
      totalRows: 0,
      validRows: 0,
      invalidRows: 0,
      missingOptionalValues: {},
      dateStart: null,
      dateEnd: null,
      menuItems: 0,
    },
  };

  const parsed = Papa.parse<Record<string, string>>(text.replace(/^﻿/, ""), {
    header: true,
    skipEmptyLines: "greedy",
    transformHeader: normaliseHeader,
  });

  const headers = parsed.meta.fields ?? [];
  result.missingColumns = REQUIRED_COLUMNS.filter((c) => !headers.includes(c));
  result.unknownColumns = headers.filter((h) => !(ALL_COLUMNS as readonly string[]).includes(h));
  if (result.missingColumns.length > 0) {
    result.errors.push({ row: 0, message: `Missing required column(s): ${result.missingColumns.join(", ")}` });
    return result;
  }
  if (result.unknownColumns.length > 0) {
    result.warnings.push({ row: 0, message: `Ignored unknown column(s): ${result.unknownColumns.join(", ")}` });
  }
  for (const e of parsed.errors.slice(0, 20)) {
    if (e.type === "FieldMismatch") {
      result.errors.push({ row: (e.row ?? 0) + 1, message: `Row has the wrong number of fields (${e.message}).` });
    }
  }

  const data = parsed.data;
  result.stats.totalRows = data.length;
  if (data.length === 0) {
    result.errors.push({ row: 0, message: "The file contains no data rows." });
    return result;
  }
  if (data.length > maxRows) {
    result.errors.push({ row: 0, message: `The file has ${data.length} rows; the maximum is ${maxRows}.` });
    return result;
  }

  const seen = new Map<string, number>();
  const missing: Record<string, number> = {};
  for (const col of OPTIONAL_COLUMNS) missing[col] = 0;
  const items = new Set<string>();

  data.forEach((raw, index) => {
    const rowNumber = index + 1;
    const rowErrors: CsvIssue[] = [];
    const err = (column: string, message: string) => rowErrors.push({ row: rowNumber, column, message });

    const date = (raw.date ?? "").trim();
    if (!isValidIsoDate(date)) err("date", "Use the YYYY-MM-DD date format.");
    else if (date > options.today) err("date", "Dates cannot be in the future.");

    const weekdayRaw = (raw.weekday ?? "").trim().toLowerCase();
    if (weekdayRaw === "") missing.weekday += 1;
    else if (isValidIsoDate(date)) {
      const expected = isoWeekday(date);
      const provided = WEEKDAY_NAMES[weekdayRaw] ?? (/^[1-7]$/.test(weekdayRaw) ? Number(weekdayRaw) : undefined);
      if (provided === undefined) err("weekday", "Unrecognised weekday.");
      else if (provided !== expected) err("weekday", "Weekday does not match the date.");
    }

    const menuItem = (raw.menu_item ?? "").trim();
    if (!menuItem) err("menu_item", "Menu item is required.");
    else if (menuItem.length > 120) err("menu_item", "Menu item must be 120 characters or fewer.");

    const unit = (raw.unit ?? "").trim().toLowerCase();
    if (!(QUANTITY_UNIT_VALUES as readonly string[]).includes(unit)) err("unit", "Unit must be kg, g or portions.");

    const prepared = parseNumber(raw.quantity_prepared);
    const served = parseNumber(raw.quantity_served);
    const discarded = parseNumber(raw.quantity_discarded);
    if (prepared === null || prepared === "invalid" || prepared < 0) err("quantity_prepared", "Enter a number ≥ 0.");
    if (served === null || served === "invalid" || served < 0) err("quantity_served", "Enter a number ≥ 0.");
    if (discarded === "invalid" || (typeof discarded === "number" && discarded < 0)) {
      err("quantity_discarded", "Enter a number ≥ 0 or leave blank.");
    }
    if (discarded === null) missing.quantity_discarded += 1;
    if (typeof prepared === "number" && typeof served === "number" && prepared >= 0 && served >= 0) {
      if (served > prepared) err("quantity_served", "Served cannot exceed prepared.");
      else if (typeof discarded === "number" && served + discarded > prepared + 1e-9) {
        err("quantity_discarded", "Served + discarded cannot exceed prepared.");
      }
    }

    const categoryRaw = (raw.food_category ?? "").trim().toLowerCase().replace(/\s+/g, "_");
    let category: FoodCategory | null = null;
    if (categoryRaw === "") missing.food_category += 1;
    else if ((FOOD_CATEGORY_VALUES as readonly string[]).includes(categoryRaw)) category = categoryRaw as FoodCategory;
    else err("food_category", `Unknown category "${raw.food_category}".`);

    const customer = (col: "expected_customers" | "actual_customers"): number | null => {
      const v = parseNumber(raw[col]);
      if (v === null) {
        missing[col] += 1;
        return null;
      }
      if (v === "invalid" || v < 0 || !Number.isInteger(v)) {
        err(col, "Enter a whole number ≥ 0 or leave blank.");
        return null;
      }
      return v;
    };
    const expectedCustomers = customer("expected_customers");
    const actualCustomers = customer("actual_customers");

    const holiday = parseBoolean(raw.is_holiday);
    if (holiday === "invalid") err("is_holiday", "Use true/false, yes/no or 1/0.");
    if (holiday === null) missing.is_holiday += 1;

    const specialEvent = (raw.special_event ?? "").trim();
    if (!specialEvent) missing.special_event += 1;
    if (specialEvent.length > 120) err("special_event", "Keep event descriptions to 120 characters.");

    if (rowErrors.length === 0) {
      const key = `${date}|${menuItem.toLowerCase()}`;
      const firstRow = seen.get(key);
      if (firstRow !== undefined) {
        rowErrors.push({ row: rowNumber, column: "menu_item", message: `Duplicate of row ${firstRow} (same date and menu item).` });
      } else {
        seen.set(key, rowNumber);
      }
    }

    if (rowErrors.length > 0) {
      result.errors.push(...rowErrors);
      result.stats.invalidRows += 1;
      return;
    }

    items.add(menuItem.toLowerCase());
    result.rows.push({
      observedOn: date,
      menuItem,
      category,
      quantityPrepared: prepared as number,
      quantityServed: served as number,
      quantityDiscarded: typeof discarded === "number" ? discarded : null,
      unit: unit as QuantityUnit,
      expectedCustomers,
      actualCustomers,
      specialEvent: specialEvent || null,
      isHoliday: holiday === true,
    });
  });

  result.stats.validRows = result.rows.length;
  result.stats.missingOptionalValues = missing;
  result.stats.menuItems = items.size;
  if (result.rows.length > 0) {
    const dates = result.rows.map((r) => r.observedOn).sort();
    result.stats.dateStart = dates[0];
    result.stats.dateEnd = dates[dates.length - 1];
  }
  // Mixed units for one item make the series incomparable.
  const unitsByItem = new Map<string, Set<string>>();
  for (const r of result.rows) {
    const k = r.menuItem.toLowerCase();
    if (!unitsByItem.has(k)) unitsByItem.set(k, new Set());
    unitsByItem.get(k)!.add(r.unit === "g" ? "kg" : r.unit);
  }
  for (const [item, units] of unitsByItem) {
    if (units.size > 1) {
      result.warnings.push({
        row: 0,
        message: `"${item}" mixes mass and portion units; it will be excluded from forecasting until made consistent.`,
      });
    }
  }
  return result;
}

/** Downloadable template. Column order matches ALL_COLUMNS; the rows are illustrative examples only. */
export const CSV_TEMPLATE = [
  ALL_COLUMNS.join(","),
  "2026-10-05,Vegetable curry,40,34,portions,monday,prepared_meals,6,120,112,,false",
  "2026-10-05,Sourdough loaf,12.5,10,kg,monday,bakery,2.5,120,112,,false",
  "2026-10-06,Vegetable curry,40,38,portions,tuesday,prepared_meals,2,130,129,Open day,false",
].join("\n");
