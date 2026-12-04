import { DateTime } from "luxon";

export const KST = "Asia/Seoul";
export const US_EASTERN = "America/New_York";

export type InvestWindow = {
  executionDate: string;
  startUtc: string;
  endUtc: string;
  startKst: string;
  endKst: string;
  rolledBecause: string | null;
};

export function kstWindowForDate(dateIso: string): { startUtc: string; endUtc: string; startKst: string; endKst: string } {
  const start = DateTime.fromISO(dateIso, { zone: KST }).set({
    hour: 23,
    minute: 30,
    second: 0,
    millisecond: 0,
  });
  const end = start.plus({ days: 1 }).startOf("day");
  return {
    startUtc: start.toUTC().toISO() ?? "",
    endUtc: end.toUTC().toISO() ?? "",
    startKst: start.toFormat("yyyy-MM-dd HH:mm"),
    endKst: end.toFormat("yyyy-MM-dd HH:mm"),
  };
}

function mondayOf(dateIso: string): DateTime {
  const date = DateTime.fromISO(dateIso, { zone: US_EASTERN });
  return date.minus({ days: date.weekday - 1 }).startOf("day");
}

/**
 * US Monday holiday rolls the KST 23:30 window to the next US trading day of the same week.
 * The clock stays on Korea time and does not move with US daylight saving time.
 */
export function resolveInvestWindow(
  weekMondayIso: string,
  usTradingDays: ReadonlySet<string>,
): InvestWindow | null {
  const monday = DateTime.fromISO(weekMondayIso, { zone: US_EASTERN }).startOf("day");
  const friday = monday.plus({ days: 4 });
  let cursor = monday;
  let rolledBecause: string | null = null;
  if (!usTradingDays.has(monday.toISODate() ?? "")) {
    rolledBecause = "미국 월요일 휴장";
    cursor = monday.plus({ days: 1 });
    while (cursor <= friday && !usTradingDays.has(cursor.toISODate() ?? "")) {
      cursor = cursor.plus({ days: 1 });
    }
    if (cursor > friday) return null;
  }
  const executionDate = cursor.toISODate();
  if (!executionDate) return null;
  const window = kstWindowForDate(executionDate);
  return { executionDate, rolledBecause, ...window };
}

export function signalSessionDate(
  executionDateIso: string,
  usTradingDays: ReadonlySet<string>,
): string | null {
  const thisMonday = mondayOf(executionDateIso);
  const previousMonday = thisMonday.minus({ days: 7 });
  let cursor = thisMonday.minus({ days: 3 });
  while (cursor >= previousMonday) {
    const iso = cursor.toISODate();
    if (iso && usTradingDays.has(iso)) return iso;
    cursor = cursor.minus({ days: 1 });
  }
  return null;
}

export function isInsideWindow(nowUtcIso: string, window: InvestWindow): boolean {
  const now = DateTime.fromISO(nowUtcIso, { zone: "utc" });
  const start = DateTime.fromISO(window.startUtc, { zone: "utc" });
  const end = DateTime.fromISO(window.endUtc, { zone: "utc" });
  return now >= start && now < end;
}

export function calendarDaysBetween(earlierIso: string, laterIso: string): number {
  const earlier = DateTime.fromISO(earlierIso, { zone: KST }).startOf("day");
  const later = DateTime.fromISO(laterIso, { zone: KST }).startOf("day");
  return Math.floor(later.diff(earlier, "days").days);
}

export function formatKst(nowUtcIso: string): string {
  return DateTime.fromISO(nowUtcIso, { zone: "utc" }).setZone(KST).toFormat("yyyy-MM-dd HH:mm");
}
