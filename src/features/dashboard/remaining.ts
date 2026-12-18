import type { ClaudeQuotaState, CodexQuotaState } from '@/types/quota';
import type { SchedulerReading } from '@/services/api/schedulerQuota';

type Snapshot = ClaudeQuotaState | CodexQuotaState;

export function remaining(snapshot: Snapshot | undefined, hours: 5 | 168, now: number) {
  if (snapshot?.status !== 'success' || ('stale' in snapshot && snapshot.stale)) return null;
  const window = snapshot.windows.find(({ id }) =>
    hours === 5 ? id === 'five-hour' : id === 'seven-day' || id === 'weekly'
  );
  if (!window || (window.periodHours != null && window.periodHours !== hours)) return null;
  if (window.resetAtMs != null && window.resetAtMs <= now) return null;
  const used = window.usedPercent;
  if (used == null || !Number.isFinite(used) || used < 0) return null;
  return Math.max(0, 100 - used);
}

export type BalanceSource = 'panel' | 'scheduler';

export interface Balance {
  value: number | null;
  resetAtMs: number | null;
  source: BalanceSource | null;
}

function panelReset(snapshot: Snapshot | undefined, hours: 5 | 168) {
  const window = snapshot?.windows.find(({ id }) =>
    hours === 5 ? id === 'five-hour' : id === 'seven-day' || id === 'weekly'
  );
  return window?.resetAtMs ?? null;
}

/**
 * Picks the balance to show: the panel's own reading when it is valid and at
 * least as new as the scheduler's, otherwise the scheduler's background reading.
 */
export function pickBalance(
  snapshot: Snapshot | undefined,
  reading: SchedulerReading | undefined,
  hours: 5 | 168,
  now: number
): Balance {
  const panel = remaining(snapshot, hours, now);
  const scheduled = reading ? (hours === 5 ? reading.fiveHour : reading.week) : undefined;
  const observed =
    snapshot && 'observedAt' in snapshot ? Date.parse(snapshot.observedAt ?? '') : NaN;
  const panelIsNewer =
    !Number.isFinite(observed) || reading?.observedAtMs == null || observed >= reading.observedAtMs;
  if (panel !== null && (scheduled?.remaining == null || panelIsNewer)) {
    return { value: panel, resetAtMs: panelReset(snapshot, hours), source: 'panel' };
  }
  if (scheduled?.remaining != null) {
    return { value: scheduled.remaining, resetAtMs: scheduled.resetAtMs, source: 'scheduler' };
  }
  return { value: null, resetAtMs: null, source: null };
}
