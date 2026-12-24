import type { HiggsfieldAccount } from '@/services/api/higgsfield';
import { DAY_MS } from '@/utils/time/durations';
import { localHour } from './activity';

export interface CreditUse {
  credits: number;
  generations: number;
}

export interface CreditSummary {
  today: CreditUse;
  last7Days: CreditUse;
  month: CreditUse;
  /** False when the history starts after the first of the month. */
  monthComplete: boolean;
  /** Last 7 days, most credits first. */
  models: Array<CreditUse & { model: string }>;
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
    monthComplete: localHour(data.historyFromMs, timeZone).date < `${month}-01`,
    models: [...models]
      .map(([model, use]) => ({ model, ...use }))
      .sort((a, b) => b.credits - a.credits),
  };
}
