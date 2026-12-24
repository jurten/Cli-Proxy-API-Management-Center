import { apiClient } from './client';
import { isRecord } from '@/utils/helpers';
import { normalizeApiBase } from '@/utils/connection';

export interface HiggsfieldTransaction {
  atMs: number;
  /** spend, refund, grant or deduct. */
  action: string;
  model: string;
  /** Negative when credits leave the account. */
  credits: number;
}

export interface HiggsfieldAccount {
  generatedAtMs: number;
  plan: string;
  credits: number;
  /** Everything from here on is included. */
  historyFromMs: number;
  transactions: HiggsfieldTransaction[];
}

const time = (value: unknown): number => (typeof value === 'string' ? Date.parse(value) : NaN);

export function parseHiggsfieldAccount(raw: unknown): HiggsfieldAccount {
  const generatedAtMs = isRecord(raw) ? time(raw.generated_at) : NaN;
  const historyFromMs = isRecord(raw) ? time(raw.history_from) : NaN;
  if (
    !isRecord(raw) ||
    typeof raw.credits !== 'number' ||
    !Array.isArray(raw.transactions) ||
    !Number.isFinite(generatedAtMs) ||
    !Number.isFinite(historyFromMs)
  ) {
    throw new Error('Invalid Higgsfield account');
  }
  return {
    generatedAtMs,
    historyFromMs,
    plan: typeof raw.plan === 'string' ? raw.plan : '',
    credits: raw.credits,
    transactions: raw.transactions.filter(isRecord).flatMap((item) => {
      const atMs = time(item.at);
      return Number.isFinite(atMs) && typeof item.credits === 'number'
        ? [
            {
              atMs,
              action: String(item.action ?? ''),
              model: String(item.name ?? ''),
              credits: item.credits,
            },
          ]
        : [];
    }),
  };
}

export const higgsfieldApi = {
  /** Served by the tailnet dashboard proxy, not the gateway: 404 anywhere else. */
  async account(apiBase: string): Promise<HiggsfieldAccount> {
    return parseHiggsfieldAccount(
      await apiClient.get<unknown>(`${normalizeApiBase(apiBase)}/host/higgsfield`)
    );
  },
};
