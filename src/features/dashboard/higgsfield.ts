import type { HiggsfieldAccount } from '@/services/api/higgsfield';
import { DAY_MS } from '@/utils/time/durations';
import { localHour } from './activity';
import { paceOf, type Pace } from './pace';

export interface CreditUse {
  credits: number;
  generations: number;
}

/** The current plan month, from the last renewal to the next. */
export interface CreditCycle extends CreditUse {
  startMs: number;
  resetAtMs: number;
  /** Net credits used in the last 24 hours of the cycle. */
  recentCredits: number;
}

export interface CreditSummary {
  /** Null when no renewal is in the history. */
  cycle: CreditCycle | null;
  today: CreditUse;
  last7Days: CreditUse;
  month: CreditUse;
  /** False when the history starts after the first of the month. */
  monthComplete: boolean;
  /** Last 7 days, most credits first. */
  models: Array<CreditUse & { model: string }>;
}

const RENEWAL = 'subscription credits';

/** Same UTC day and time next month, or that month's last day if it is shorter. */
export function nextMonth(atMs: number): number {
  const date = new Date(atMs);
  const day = date.getUTCDate();
  date.setUTCMonth(date.getUTCMonth() + 1);
  if (date.getUTCDate() !== day) date.setUTCDate(0);
  return date.getTime();
}

/**
 * Higgsfield does not report a reset date. The plan's grant marks each renewal, and the
 * next one follows a month later.
 */
function currentCycle(data: HiggsfieldAccount): CreditCycle | null {
  const startMs = data.transactions.reduce(
    (latest, { action, model, atMs }) =>
      action === 'grant' && model.toLowerCase() === RENEWAL ? Math.max(latest, atMs) : latest,
    -Infinity
  );
  if (!Number.isFinite(startMs)) return null;
  const cycle = {
    startMs,
    resetAtMs: nextMonth(startMs),
    credits: 0,
    generations: 0,
    recentCredits: 0,
  };
  for (const { atMs, action, credits } of data.transactions) {
    if (atMs < startMs || (action !== 'spend' && action !== 'refund')) continue;
    cycle.credits -= credits;
    if (action === 'spend') cycle.generations += 1;
    if (atMs > data.generatedAtMs - DAY_MS) cycle.recentCredits -= credits;
  }
  return cycle;
}

/** The cycle as a quota window: used credits against used plus remaining, top-ups included. */
export function creditPace(data: HiggsfieldAccount, cycle: CreditCycle, now: number): Pace {
  const used = Math.max(0, cycle.credits);
  const total = used + Math.max(0, data.credits);
  return paceOf(
    {
      windowMs: cycle.resetAtMs - cycle.startMs,
      resetAtMs: cycle.resetAtMs,
      usedPercent: total > 0 ? (used / total) * 100 : 100,
      usd: used,
      recentUsd: Math.max(0, cycle.recentCredits),
    },
    data.generatedAtMs,
    Math.max(now, data.generatedAtMs)
  );
}

/**
 * Credits spent on generations, less refunds. Grants and deductions are the plan
 * renewing its balance, not use.
 */
export function summarizeCredits(data: HiggsfieldAccount, timeZone: string): CreditSummary {
  const today = localHour(data.generatedAtMs, timeZone).date;
  const month = today.slice(0, 7);
  const empty = (): CreditUse => ({ credits: 0, generations: 0 });
  const summary = { today: empty(), last7Days: empty(), month: empty() };
  const models = new Map<string, CreditUse>();

  for (const { atMs, action, model, credits } of data.transactions) {
    if (action !== 'spend' && action !== 'refund') continue;
    const add = (use: CreditUse) => {
      use.credits -= credits;
      if (action === 'spend') use.generations += 1;
    };
    const { date } = localHour(atMs, timeZone);
    if (date === today) add(summary.today);
    if (date.startsWith(month)) add(summary.month);
    if (atMs > data.generatedAtMs - 7 * DAY_MS) {
      add(summary.last7Days);
      const use = models.get(model) ?? empty();
      add(use);
      models.set(model, use);
    }
  }
  return {
    ...summary,
    cycle: currentCycle(data),
    monthComplete: localHour(data.historyFromMs, timeZone).date < `${month}-01`,
    models: [...models]
      .map(([model, use]) => ({ model, ...use }))
      .sort((a, b) => b.credits - a.credits),
  };
}
