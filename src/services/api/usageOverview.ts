import { apiClient } from './client';
import { isRecord } from '@/utils/helpers';
import { normalizeApiBase } from '@/utils/connection';

export const USAGE_PLUGIN_ID = 'cpa-usage-statistics';

export interface UsageTotals {
  requests: number;
  failedRequests: number;
  tokens: number;
  cacheReadTokens: number;
  usd: number;
  /** 0–1: share of tokens that matched a known price. */
  priceCoverage: number;
}

export interface UsageHour {
  atMs: number;
  provider: string;
  requests: number;
  tokens: number;
  usd: number;
}

export interface UsageModel extends UsageTotals {
  provider: string;
  model: string;
}

export interface UsageWindow {
  windowMs: number;
  usedPercent: number | null;
  resetAtMs: number | null;
  usd: number;
  /** Spend in the last 24 hours, clipped to this window. */
  recentUsd: number;
}

export interface UsageAccount {
  observedAtMs: number | null;
  windows: UsageWindow[];
}

export interface UsageOverview {
  generatedAtMs: number;
  timeZone: string;
  /** Start of the recorded history; null when nothing has been recorded. */
  firstEventAtMs: number | null;
  today: UsageTotals;
  yesterdaySameTime: UsageTotals;
  last7Days: UsageTotals;
  previous7Days: UsageTotals;
  month: UsageTotals;
  hourlyFromMs: number;
  hourly: UsageHour[];
  models: UsageModel[];
  /** Keyed by the gateway's auth index. */
  accounts: Map<string, UsageAccount>;
}

const num = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;

const time = (value: unknown): number | null => {
  const ms = typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(ms) ? ms : null;
};

const records = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.filter(isRecord) : [];

function toTotals(value: unknown): UsageTotals {
  const raw = isRecord(value) ? value : {};
  return {
    requests: num(raw.requests),
    failedRequests: num(raw.failed_requests),
    tokens: num(raw.tokens),
    cacheReadTokens: num(raw.cache_read_tokens),
    usd: num(raw.usd),
    priceCoverage: num(raw.price_coverage),
  };
}

const toWindow = (raw: Record<string, unknown>): UsageWindow => ({
  windowMs: num(raw.window_seconds) * 1000,
  usedPercent:
    typeof raw.used_percent === 'number' && Number.isFinite(raw.used_percent)
      ? Math.min(100, Math.max(0, raw.used_percent))
      : null,
  resetAtMs: time(raw.reset_at),
  usd: num(raw.usd),
  recentUsd: num(raw.recent_usd),
});

export function parseUsageOverview(raw: unknown): UsageOverview {
  const generatedAtMs = isRecord(raw) ? time(raw.generated_at) : null;
  // An older plugin or a proxy page can answer 200 with something else entirely.
  if (!isRecord(raw) || !isRecord(raw.spend) || generatedAtMs === null) {
    throw new Error('Invalid usage overview');
  }
  const spend = raw.spend;
  return {
    generatedAtMs,
    timeZone: typeof raw.timezone === 'string' && raw.timezone ? raw.timezone : 'UTC',
    firstEventAtMs: time(raw.first_event_at),
    today: toTotals(spend.today),
    yesterdaySameTime: toTotals(spend.yesterday_same_time),
    last7Days: toTotals(spend.last_7_days),
    previous7Days: toTotals(spend.previous_7_days),
    month: toTotals(spend.month),
    hourlyFromMs: time(raw.hourly_from) ?? generatedAtMs,
    hourly: records(raw.hourly).flatMap((hour) => {
      const atMs = time(hour.at);
      return atMs === null
        ? []
        : [
            {
              atMs,
              provider: String(hour.provider ?? ''),
              requests: num(hour.requests),
              tokens: num(hour.tokens),
              usd: num(hour.usd),
            },
          ];
    }),
    models: records(raw.models).map((model) => ({
      ...toTotals(model),
      provider: String(model.provider ?? ''),
      model: String(model.model ?? ''),
    })),
    accounts: new Map(
      records(raw.accounts).flatMap((account): [string, UsageAccount][] =>
        typeof account.auth_index === 'string' && account.auth_index
          ? [
              [
                account.auth_index,
                {
                  observedAtMs: time(account.observed_at),
                  windows: records(account.windows)
                    .map(toWindow)
                    .filter(({ windowMs }) => windowMs > 0)
                    .sort((a, b) => a.windowMs - b.windowMs),
                },
              ],
            ]
          : []
      )
    ),
  };
}

/** Plugin routes are only mounted under /v0/management, hence the absolute URLs. */
const pluginUrl = (apiBase: string, path: string) =>
  `${normalizeApiBase(apiBase)}/v0/management/plugins/${USAGE_PLUGIN_ID}${path}`;

export const usageOverviewApi = {
  async get(apiBase: string, timeZone: string): Promise<UsageOverview> {
    return parseUsageOverview(
      await apiClient.get<unknown>(pluginUrl(apiBase, '/overview'), { params: { tz: timeZone } })
    );
  },
  /** Asks the plugin to read every account's quota now instead of at its next poll. */
  observeQuota: (apiBase: string) => apiClient.post<unknown>(pluginUrl(apiBase, '/cycles/refresh')),
};
