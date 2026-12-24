import type { UsageHour, UsageOverview } from '@/services/api/usageOverview';
import { HOUR_MS } from '@/utils/time/durations';

export type UsageMetric = 'usd' | 'tokens' | 'requests';

export interface LocalHour {
  /** YYYY-MM-DD in the chosen zone. */
  date: string;
  /** 0 = Monday. */
  weekday: number;
  hour: number;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

export function localHour(atMs: number, timeZone: string): LocalHour {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
    });
    formatters.set(timeZone, formatter);
  }
  const parts: Record<string, string> = {};
  for (const { type, value } of formatter.formatToParts(atMs)) parts[type] = value;
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  return {
    date,
    weekday: (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7,
    hour: Number(parts.hour),
  };
}

const shiftDate = (date: string, days: number): string => {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
};

export interface UsageDay {
  date: string;
  total: number;
  byProvider: Map<string, number>;
}

type Activity = Pick<
  UsageOverview,
  'hourly' | 'timeZone' | 'firstEventAtMs' | 'hourlyFromMs' | 'generatedAtMs'
>;

/** Calendar days up to today, starting no earlier than the recorded history. */
export function dailyUsage(data: Activity, metric: UsageMetric, days: number): UsageDay[] {
  if (data.firstEventAtMs === null) return [];
  const today = localHour(data.generatedAtMs, data.timeZone).date;
  const first = localHour(data.firstEventAtMs, data.timeZone).date;
  const series = new Map<string, UsageDay>();
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = shiftDate(today, -offset);
    if (date >= first) series.set(date, { date, total: 0, byProvider: new Map() });
  }
  for (const hour of data.hourly) {
    const day = series.get(localHour(hour.atMs, data.timeZone).date);
    if (!day) continue;
    day.total += hour[metric];
    day.byProvider.set(hour.provider, (day.byProvider.get(hour.provider) ?? 0) + hour[metric]);
  }
  return [...series.values()];
}

export interface HeatCell {
  weekday: number;
  hour: number;
  /** Average per occurrence of this hour; null when it has not been recorded yet. */
  average: number | null;
}

export interface ActivityPattern {
  /** 7 rows (Monday first) of 24 hours. */
  rows: HeatCell[][];
  max: number;
  peak: HeatCell | null;
  /** First hour of the busiest three-hour stretch across all days. */
  busiestStart: number | null;
  /** 0–1: share of all activity inside that stretch. */
  busiestShare: number;
}

export const BUSIEST_HOURS = 3;

/**
 * Average activity per weekday and hour. Averaging over the hours actually
 * covered keeps a weekday recorded three times from outranking one recorded twice.
 */
export function activityPattern(data: Activity, metric: UsageMetric): ActivityPattern {
  const sums = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  const covered = Array.from({ length: 7 }, () => new Array<number>(24).fill(0));
  const add = (grid: number[][], atMs: number, amount: number) => {
    const { weekday, hour } = localHour(atMs, data.timeZone);
    grid[weekday][hour] += amount;
  };
  if (data.firstEventAtMs !== null) {
    const from = Math.max(data.hourlyFromMs, data.firstEventAtMs);
    for (let at = from; at <= data.generatedAtMs; at += HOUR_MS) add(covered, at, 1);
  }
  data.hourly.forEach((hour: UsageHour) => add(sums, hour.atMs, hour[metric]));

  let max = 0;
  let peak: HeatCell | null = null;
  const rows = sums.map((row, weekday) =>
    row.map((sum, hour): HeatCell => {
      // A bucket can exist just before the first covered step: it still counts as one.
      const count = Math.max(covered[weekday][hour], sum > 0 ? 1 : 0);
      const cell = { weekday, hour, average: count > 0 ? sum / count : null };
      if (cell.average !== null && cell.average > max) {
        max = cell.average;
        peak = cell;
      }
      return cell;
    })
  );

  const byHour = Array.from({ length: 24 }, (_, hour) => {
    const known = rows.flatMap((row) => row[hour].average ?? []);
    return known.length ? known.reduce((sum, value) => sum + value, 0) / known.length : 0;
  });
  const total = byHour.reduce((sum, value) => sum + value, 0);
  let busiestStart: number | null = null;
  let busiest = 0;
  for (let start = 0; start < 24; start += 1) {
    let stretch = 0;
    for (let step = 0; step < BUSIEST_HOURS; step += 1) stretch += byHour[(start + step) % 24];
    if (stretch > busiest) {
      busiest = stretch;
      busiestStart = start;
    }
  }
  return { rows, max, peak, busiestStart, busiestShare: total > 0 ? busiest / total : 0 };
}

/** Month-end spend if the daily average so far holds; null until a full day is recorded. */
export function projectMonth(
  data: Pick<UsageOverview, 'timeZone' | 'firstEventAtMs' | 'generatedAtMs' | 'month'>
): number | null {
  if (data.firstEventAtMs === null) return null;
  const now = localHour(data.generatedAtMs, data.timeZone);
  const [year, month, day] = now.date.split('-').map(Number);
  const monthDays = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const passed = day - 1 + now.hour / 24;
  const recorded = Math.min(passed, (data.generatedAtMs - data.firstEventAtMs) / (24 * HOUR_MS));
  if (recorded < 1) return null;
  return data.month.usd + (data.month.usd / recorded) * (monthDays - passed);
}

/** Relative change in percent; null when there is nothing fair to compare with. */
export const changePercent = (current: number, previous: number): number | null =>
  previous > 0 ? ((current - previous) / previous) * 100 : null;
