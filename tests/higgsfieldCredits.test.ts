import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import i18n from '../src/i18n/index';
import { HiggsfieldCredits } from '../src/features/dashboard/components/HiggsfieldCredits';
import { summarizeCredits } from '../src/features/dashboard/higgsfield';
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

  test('says when the month is only partly covered', () => {
    expect(render({ ...raw, history_from: '2026-12-05T15:00:00Z' })).toContain('Since Dec 5');
  });

  test('is absent without Higgsfield, and explains a failed reading', () => {
    expect(render(null)).toBe('');
    expect(render(null, true)).toContain('higgsfield auth login');
    expect(render(raw, true)).toContain('Refresh failed');
  });
});
