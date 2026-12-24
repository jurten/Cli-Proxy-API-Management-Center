import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import i18n from '../src/i18n/index';
import { HiggsfieldCredits } from '../src/features/dashboard/components/HiggsfieldCredits';
import { HiggsfieldQuota } from '../src/features/dashboard/components/HiggsfieldQuota';
import { creditPace, nextMonth, summarizeCredits } from '../src/features/dashboard/higgsfield';
import { parseHiggsfieldAccount } from '../src/services/api/higgsfield';

const zone = 'America/Argentina/Buenos_Aires';
const tx = (at: string, credits: number, action = 'spend', name = 'Seedance') => ({
  at,
  credits,
  action,
  name,
});
const raw = {
  generated_at: '2026-12-24T15:00:00Z',
  history_from: '2026-11-23T15:00:00Z',
  plan: 'plus',
  credits: 167.48,
  transactions: [
    tx('2026-12-24T04:00:00Z', -8),
    tx('2026-12-24T02:00:00Z', -2, 'spend', 'Nano Banana'), // still the 23rd in Buenos Aires
    tx('2026-12-23T12:00:00Z', 2, 'refund', 'Nano Banana'),
    tx('2026-12-08T00:00:00Z', 1000, 'grant', 'Subscription Credits'),
    tx('2026-12-08T00:00:00Z', -1000, 'deduct', 'Subscription Credits Reset'),
    tx('2026-12-02T12:00:00Z', -30),
    tx('2026-11-30T12:00:00Z', -500),
  ],
};

describe('Higgsfield credits', () => {
  const language = i18n.language;
  beforeAll(() => i18n.changeLanguage('en'));
  afterAll(() => i18n.changeLanguage(language));

  const render = (data: unknown, failed = false) =>
    renderToStaticMarkup(
      createElement(HiggsfieldCredits, {
        data: data ? parseHiggsfieldAccount(data) : null,
        failed,
        timeZone: zone,
      })
    )
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ');

  test('counts generations less refunds, in the viewer time zone, without plan renewals', () => {
    const summary = summarizeCredits(parseHiggsfieldAccount(raw), zone);
    expect(summary.today).toEqual({ credits: 8, generations: 1 });
    expect(summary.last7Days).toEqual({ credits: 8, generations: 2 });
    expect(summary.month).toEqual({ credits: 38, generations: 3 });
    expect(summary.monthComplete).toBe(true);
    expect(summary.models).toEqual([
      { model: 'Seedance', credits: 8, generations: 1 },
      { model: 'Nano Banana', credits: 0, generations: 1 },
    ]);
  });

  test('rejects answers that are not an account', () => {
    expect(() => parseHiggsfieldAccount('<!doctype html>')).toThrow();
    expect(() => parseHiggsfieldAccount({ ...raw, credits: undefined })).toThrow();
  });

  test('shows the balance, plan and models', () => {
    const page = render(raw);
    expect(page).toContain('167.48');
    expect(page).toContain('Plus plan');
    expect(page).toContain('Seedance');
  });

  // Relative to today: rows compare the reset with the real clock.
  const live = (credits: number, spent: number, daysAgo = 15) => {
    const at = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
    return {
      ...raw,
      generated_at: at(0),
      history_from: at(31),
      credits,
      transactions: [
        tx(at(2), -spent),
        tx(at(daysAgo), 1000, 'grant', 'Subscription Credits'),
        tx(at(daysAgo + 1), -40),
      ],
    };
  };
  const renderQuota = (data: unknown, failed = false) =>
    renderToStaticMarkup(
      createElement(HiggsfieldQuota, {
        data: parseHiggsfieldAccount(data),
        failed,
        timeZone: zone,
      })
    )
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ');

  test('takes the reset from the last renewal, a month later', () => {
    const at = (value: string) => Date.parse(value);
    expect(nextMonth(at('2026-12-08T00:57:50Z'))).toBe(at('2027-01-08T00:57:50Z'));
    expect(nextMonth(at('2027-01-31T10:00:00Z'))).toBe(at('2027-02-28T10:00:00Z'));

    const account = parseHiggsfieldAccount(raw);
    const { cycle } = summarizeCredits(account, zone);
    expect(cycle).toEqual({
      startMs: at('2026-12-08T00:00:00Z'),
      resetAtMs: at('2027-01-08T00:00:00Z'),
      credits: 8,
      generations: 2,
      recentCredits: 10,
    });
    const pace = creditPace(account, cycle!, account.generatedAtMs);
    expect(pace.state).toBe('slow');
    expect(pace.used).toBeCloseTo((8 / 175.48) * 100);
    expect(pace.recentProjected).toBeGreaterThan(pace.used!);
  });

  test('reads like a quota window', () => {
    const fast = renderQuota(live(167.48, 832.52));
    expect(fast).toContain('Plus plan');
    expect(fast).toContain('832.52 of 1,000 credits');
    expect(fast).toContain('17% left');
    expect(fast).toContain('Runs out early');
    expect(fast).toContain('Resets in');
    expect(renderQuota(live(0, 1000))).toContain('Used up');
    expect(renderQuota(live(500, 500), true)).toContain('Refresh failed');
  });

  test('says so when no renewal is known', () => {
    const data = live(500, 500);
    data.transactions = data.transactions.filter(({ action }) => action !== 'grant');
    expect(renderQuota(data)).toContain('Reset date unknown');
  });

  test('compares the daily rate with what would last', () => {
    const page = render(live(167.48, 832.52));
    expect(page).toContain('118.93');
    expect(page).toContain('a day lasts until the reset');
    expect(page).toContain('Used since the reset');
  });

  test('says when the month is only partly covered', () => {
    const transactions = raw.transactions.filter(({ action }) => action !== 'grant');
    expect(render({ ...raw, transactions, history_from: '2026-12-05T15:00:00Z' })).toContain(
      'Since Dec 5'
    );
  });

  test('is absent without Higgsfield, and explains a failed reading', () => {
    expect(render(null)).toBe('');
    expect(render(null, true)).toContain('higgsfield auth login');
    expect(render(raw, true)).toContain('Refresh failed');
  });
});
