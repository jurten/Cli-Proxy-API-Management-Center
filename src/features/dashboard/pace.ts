import type { UsageWindow } from '@/services/api/usageOverview';
import { DAY_MS, MINUTE_MS } from '@/utils/time/durations';

/**
 * - fast: runs out before the reset
 * - steady: lands close to fully used at the reset
 * - slow: leaves a sizeable share unused
 * - early: too little of the window has passed to project anything
 * - idle: an untouched window that only starts with the next request
 */
export type PaceState = 'fast' | 'steady' | 'slow' | 'early' | 'idle' | 'exhausted' | 'unknown';

export interface Pace {
  state: PaceState;
  used: number | null;
  /** 0–100: how much of the window has passed, i.e. where an even pace would be. */
  elapsed: number | null;
  /** Percent used at the reset if the window's average pace holds; may exceed 100. */
  projected: number | null;
  /** The same projection from the last 24 hours only; null for short or young windows. */
  recentProjected: number | null;
  runsOutAtMs: number | null;
  resetAtMs: number | null;
}

export const STEADY_FROM = 85;
/** Running dry this close to the reset still counts as a full, well-paced window. */
export const STEADY_TO = 105;
const EARLY_ELAPSED = 5;

const UNKNOWN: Pace = {
  state: 'unknown',
  used: null,
  elapsed: null,
  projected: null,
  recentProjected: null,
  runsOutAtMs: null,
  resetAtMs: null,
};

/**
 * Projects a quota window. Rates use the time of the reading, not the current
 * time: a reading from an hour ago says nothing about the hour since.
 */
export function paceOf(window: UsageWindow, observedAtMs: number | null, now: number): Pace {
  const { usedPercent: used, resetAtMs, windowMs } = window;
  if (used === null || resetAtMs === null || resetAtMs <= now) return UNKNOWN;
  const startMs = resetAtMs - windowMs;
  const percentElapsed = (at: number) =>
    Math.min(100, Math.max(0, ((at - startMs) / windowMs) * 100));
  const readAt = Math.min(now, observedAtMs ?? now);
  const elapsedAtReading = percentElapsed(readAt);
  const base: Pace = { ...UNKNOWN, used, elapsed: percentElapsed(now), resetAtMs };

  if (used >= 100) return { ...base, state: 'exhausted' };
  // Codex slides an unused window forward, so its reset stays a full window away.
  if (used === 0 && readAt - startMs < 5 * MINUTE_MS) {
    return { ...base, state: 'idle', elapsed: null };
  }
  if (elapsedAtReading < EARLY_ELAPSED) return { ...base, state: 'early' };

  const projected = (used / elapsedAtReading) * 100;
  const perMs = used / (readAt - startMs);
  const runsOutAtMs = projected > STEADY_TO ? readAt + (100 - used) / perMs : null;
  const recentProjected =
    windowMs > DAY_MS && readAt - startMs > DAY_MS && window.usd > 0
      ? used + ((used * window.recentUsd) / window.usd / DAY_MS) * (resetAtMs - readAt)
      : null;
  return {
    ...base,
    state: projected > STEADY_TO ? 'fast' : projected >= STEADY_FROM ? 'steady' : 'slow',
    projected,
    recentProjected,
    runsOutAtMs,
  };
}

/** Dollar value of a full window, inferred from what the used share has cost so far. */
export const fullWindowUsd = ({ usd, usedPercent }: UsageWindow): number | null =>
  usd > 0 && usedPercent !== null && usedPercent >= 1 ? usd / (usedPercent / 100) : null;
