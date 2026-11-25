/**
 * Time-zone aware helpers built on Intl (no external dependency).
 * Pickup windows are defined in the recipient's local time, while all
 * instants are stored as UTC timestamps.
 */

export interface ZonedParts {
  year: number;
  month: number; // 1–12
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: number; // 0 = Sunday … 6 = Saturday
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function partsFormatter(timeZone: string): Intl.DateTimeFormat {
  let f = formatterCache.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      weekday: "short",
    });
    formatterCache.set(timeZone, f);
  }
  return f;
}

const WEEKDAY_INDEX: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function zonedParts(date: Date, timeZone: string): ZonedParts {
  const parts = partsFormatter(timeZone).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "0";
  return {
    year: Number(get("year")),
    month: Number(get("month")),
    day: Number(get("day")),
    hour: Number(get("hour")) % 24,
    minute: Number(get("minute")),
    second: Number(get("second")),
    weekday: WEEKDAY_INDEX[get("weekday")] ?? 0,
  };
}

/** Offset (ms) of `timeZone` from UTC at the given instant. */
function offsetMs(date: Date, timeZone: string): number {
  const p = zonedParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

/**
 * Convert a local wall-clock time in `timeZone` to a UTC instant.
 * Handles DST by re-checking the offset at the candidate instant.
 */
export function zonedWallTimeToUtc(
  local: { year: number; month: number; day: number; hour: number; minute: number },
  timeZone: string,
): Date {
  const guess = Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute);
  let instant = guess - offsetMs(new Date(guess), timeZone);
  const second = guess - offsetMs(new Date(instant), timeZone);
  if (second !== instant) instant = second;
  return new Date(instant);
}

/** Parse "HH:MM" or "HH:MM:SS" into minutes after midnight. */
export function parseTimeOfDay(value: string): number {
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(value.trim());
  if (!match) throw new Error(`Invalid time of day: ${value}`);
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) throw new Error(`Invalid time of day: ${value}`);
  return hours * 60 + minutes;
}

export interface PickupWindow {
  days: readonly number[]; // 0 = Sunday … 6 = Saturday
  start: string; // "HH:MM"
  end: string; // "HH:MM"
  timeZone: string;
}

/**
 * Earliest instant ≥ `from` that falls inside the recipient's pickup window.
 * Searches up to 8 local days ahead; returns null when no window exists.
 */
export function earliestPickupWithinWindow(from: Date, window: PickupWindow): Date | null {
  if (window.days.length === 0) return null;
  const startMin = parseTimeOfDay(window.start);
  const endMin = parseTimeOfDay(window.end);
  if (endMin <= startMin) return null;
  const local = zonedParts(from, window.timeZone);
  // Walk local calendar days (using UTC date arithmetic on the local date).
  for (let offset = 0; offset <= 8; offset += 1) {
    const dayDate = new Date(Date.UTC(local.year, local.month - 1, local.day + offset));
    const weekday = dayDate.getUTCDay();
    if (!window.days.includes(weekday)) continue;
    const ymd = { year: dayDate.getUTCFullYear(), month: dayDate.getUTCMonth() + 1, day: dayDate.getUTCDate() };
    const windowStart = zonedWallTimeToUtc({ ...ymd, hour: Math.floor(startMin / 60), minute: startMin % 60 }, window.timeZone);
    const windowEnd = zonedWallTimeToUtc({ ...ymd, hour: Math.floor(endMin / 60), minute: endMin % 60 }, window.timeZone);
    if (from.getTime() > windowEnd.getTime()) continue;
    return from.getTime() >= windowStart.getTime() ? from : windowStart;
  }
  return null;
}

export function hoursBetween(a: Date, b: Date): number {
  return (b.getTime() - a.getTime()) / 3_600_000;
}

/** "in 3 h", "in 2 d", "4 h ago" — compact relative time. */
export function formatRelative(target: Date, now: Date = new Date()): string {
  const diffMin = Math.round((target.getTime() - now.getTime()) / 60_000);
  const abs = Math.abs(diffMin);
  let text: string;
  if (abs < 1) return "now";
  if (abs < 60) text = `${abs} min`;
  else if (abs < 60 * 48) text = `${Math.round(abs / 60)} h`;
  else text = `${Math.round(abs / 1440)} d`;
  return diffMin >= 0 ? `in ${text}` : `${text} ago`;
}

export function formatDateTime(date: Date | string | null | undefined, timeZone?: string): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(d);
}

export function formatDate(date: Date | string | null | undefined, timeZone?: string): string {
  if (!date) return "—";
  const d = typeof date === "string" ? (date.length === 10 ? new Date(`${date}T12:00:00Z`) : new Date(date)) : date;
  return new Intl.DateTimeFormat("en-GB", { timeZone: date && typeof date === "string" && date.length === 10 ? "UTC" : timeZone, day: "numeric", month: "short", year: "numeric" }).format(d);
}

/** YYYY-MM-DD for an instant in a given time zone. */
export function localDateString(date: Date, timeZone: string): string {
  const p = zonedParts(date, timeZone);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** Add days to a YYYY-MM-DD string. */
export function addDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** ISO weekday 1 = Monday … 7 = Sunday for a YYYY-MM-DD string. */
export function isoWeekday(isoDate: string): number {
  const day = new Date(`${isoDate}T00:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

/** Interpret a `<input type="datetime-local">` value ("YYYY-MM-DDTHH:mm") in `timeZone`. */
export function localInputToUtc(value: string, timeZone: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!m) throw new Error(`Invalid local date-time: ${value}`);
  return zonedWallTimeToUtc(
    { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]), hour: Number(m[4]), minute: Number(m[5]) },
    timeZone,
  );
}

/** Format an instant as a `datetime-local` input value in `timeZone`. */
export function utcToLocalInput(date: Date, timeZone: string): string {
  const p = zonedParts(date, timeZone);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}
