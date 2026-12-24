import { apiClient } from './client';
import { normalizeApiBase } from '@/utils/connection';

/** One quota window as reported by the codex-quota-scheduler plugin. */
export interface SchedulerWindow {
  remaining: number | null;
  resetAtMs: number | null;
}

export interface SchedulerReading {
  fiveHour: SchedulerWindow;
  week: SchedulerWindow;
  /** When the scheduler last saw this account's quota, if known. */
  observedAtMs: number | null;
  /** Manual resets left as of the last background read; Codex only. */
  resetCredits: number | null;
}

/** Readings keyed by auth index (Claude) and by auth id (Codex). */
export interface SchedulerQuota {
  byIndex: Map<string, SchedulerReading>;
  byId: Map<string, SchedulerReading>;
}

type RawWindow = {
  remaining_percent?: number;
  exhausted?: boolean;
  missing?: boolean;
  reset_at?: string;
};

type RawStatus = {
  generated_at?: string;
  accounts?: Array<{
    auth_id?: string;
    five_hour?: RawWindow;
    long_window?: RawWindow;
    cache_age_seconds?: number;
    quota_observed_seconds_ago?: number;
    reset_credits_available_count?: number;
  }>;
  claude_accounts?: Array<{
    auth_index?: string;
    observed_at?: string;
    five_hour?: RawWindow;
    long_window?: RawWindow;
  }>;
};

export const SCHEDULER_PLUGIN_ID = 'codex-quota-scheduler';

const time = (value: string | undefined): number | null => {
  if (!value) return null;
  const ms = Date.parse(value);
  // Go encodes zero times as 0001-01-01; treat anything before 2000 as unknown.
  return Number.isFinite(ms) && ms > 946684800000 ? ms : null;
};

function toWindow(raw: RawWindow | undefined, now: number): SchedulerWindow {
  const resetAtMs = time(raw?.reset_at);
  if (!raw || raw.missing || (resetAtMs !== null && resetAtMs <= now)) {
    return { remaining: null, resetAtMs: null };
  }
  const value = raw.exhausted ? 0 : Number(raw.remaining_percent);
  return {
    remaining: Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : null,
    resetAtMs,
  };
}

export function parseSchedulerStatus(raw: unknown, now = Date.now()): SchedulerQuota {
  const status = (raw && typeof raw === 'object' ? raw : {}) as RawStatus;
  const byIndex = new Map<string, SchedulerReading>();
  const byId = new Map<string, SchedulerReading>();
  const generated = time(status.generated_at) ?? now;

  for (const account of status.claude_accounts ?? []) {
    if (!account.auth_index) continue;
    byIndex.set(account.auth_index, {
      fiveHour: toWindow(account.five_hour, now),
      week: toWindow(account.long_window, now),
      observedAtMs: time(account.observed_at),
      resetCredits: null,
    });
  }
  for (const account of status.accounts ?? []) {
    if (!account.auth_id) continue;
    const age = account.quota_observed_seconds_ago ?? account.cache_age_seconds;
    const credits = account.reset_credits_available_count;
    byId.set(account.auth_id, {
      fiveHour: toWindow(account.five_hour, now),
      week: toWindow(account.long_window, now),
      observedAtMs: typeof age === 'number' && age >= 0 ? generated - age * 1000 : null,
      resetCredits: typeof credits === 'number' && credits >= 0 ? credits : null,
    });
  }
  return { byIndex, byId };
}

export const schedulerQuotaApi = {
  /**
   * Plugin management routes are only mounted under /v0/management, so this
   * uses an absolute URL; the client still attaches the management key.
   */
  async status(apiBase: string): Promise<SchedulerQuota> {
    const base = normalizeApiBase(apiBase);
    const data = await apiClient.get<unknown>(
      `${base}/v0/management/plugins/${SCHEDULER_PLUGIN_ID}/status`,
      { params: { format: 'json' } }
    );
    return parseSchedulerStatus(data);
  },
};
