import type { TFunction } from 'i18next';
import { DAY_MS, MINUTE_MS } from '@/utils/time/durations';
import { formatCompactNumber } from '@/utils/format';
import type { UsageMetric } from './activity';
import { splitWindowMinutes } from './utils';

export function formatUsd(value: number, language: string): string {
  const digits = Math.abs(value) >= 1000 ? 0 : 2;
  return value.toLocaleString(language, {
    style: 'currency',
    currency: 'USD',
    currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export const formatShare = (percent: number, language: string, digits = 0): string =>
  (percent / 100).toLocaleString(language, { style: 'percent', maximumFractionDigits: digits });

export const formatChange = (percent: number, language: string): string =>
  (percent / 100).toLocaleString(language, {
    style: 'percent',
    maximumFractionDigits: 0,
    signDisplay: 'exceptZero',
  });

export const formatMetric = (value: number, metric: UsageMetric, language: string): string =>
  metric === 'usd' ? formatUsd(value, language) : formatCompactNumber(value);

/** Two largest units: 2d 4h, 3h 20m, 12m. */
export function formatSpan(ms: number, t: TFunction): string {
  if (ms >= DAY_MS) {
    const hours = Math.floor(ms / (60 * MINUTE_MS));
    return t('dashboard.window_dh', { days: Math.floor(hours / 24), hours: hours % 24 });
  }
  const { hours, minutes } = splitWindowMinutes(Math.max(1, Math.floor(ms / MINUTE_MS)));
  if (hours === 0) return t('dashboard.window_m', { minutes });
  if (minutes === 0) return t('dashboard.window_h', { hours });
  return t('dashboard.window_hm', { hours, minutes });
}

/** Weekday and time, for windows of up to a week. */
export const formatMoment = (atMs: number, language: string, timeZone: string): string =>
  new Date(atMs).toLocaleString(language, {
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  });

/** Date and time, for longer windows. */
export const formatDatedMoment = (atMs: number, language: string, timeZone: string): string =>
  new Date(atMs).toLocaleString(language, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  });

export const formatHour = (hour: number): string => `${String(hour % 24).padStart(2, '0')}:00`;

/** 0 = Monday; 5 January 2026 was one. */
export const formatWeekday = (
  weekday: number,
  language: string,
  style: 'short' | 'long' = 'short'
): string =>
  new Date(Date.UTC(2026, 0, 5 + weekday)).toLocaleDateString(language, {
    weekday: style,
    timeZone: 'UTC',
  });

export const formatDay = (date: string, language: string): string =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString(language, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
