import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../src/i18n/index';
import { parseSchedulerStatus } from '../src/services/api/schedulerQuota';
import { parseUsageOverview, type UsageWindow } from '../src/services/api/usageOverview';
import { UsageDashboard } from '../src/features/dashboard/components/UsageDashboard';
import {
  activityPattern,
  changePercent,
  dailyUsage,
  localHour,
  projectMonth,
} from '../src/features/dashboard/activity';
import { fullWindowUsd, paceOf } from '../src/features/dashboard/pace';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const now = Date.parse('2026-12-23T15:00:00Z');

/** A weekly window `elapsedDays` in, with `usedPercent` gone. */
const week = (elapsedDays: number, usedPercent: number | null, rest = {}): UsageWindow => ({
  windowMs: 7 * DAY,
  usedPercent,
  resetAtMs: now + (7 - elapsedDays) * DAY,
  usd: 0,
  recentUsd: 0,
  ...rest,
});

describe('quota pace', () => {
  test('says when a window runs out before its reset', () => {
    // 70% in 3.5 days is 20% a day: the last 30% lasts 1.5 days, 2 days before the reset.
    const pace = paceOf(week(3.5, 70), now, now);
    expect(pace.state).toBe('fast');
    expect(pace.projected).toBeCloseTo(140);
    expect(pace.runsOutAtMs).toBeCloseTo(now + 1.5 * DAY, -3);
    expect(pace.elapsed).toBeCloseTo(50);
  });

  test('separates a full window from one that leaves quota unused', () => {
    expect(paceOf(week(3.5, 47), now, now).state).toBe('steady');
    expect(paceOf(week(3.5, 52), now, now).state).toBe('steady');
    expect(paceOf(week(3.5, 53), now, now).state).toBe('fast');
    const slow = paceOf(week(3.5, 20), now, now);
    expect(slow.state).toBe('slow');
    expect(slow.projected).toBeCloseTo(40);
    expect(slow.runsOutAtMs).toBeNull();
  });

  test('measures the rate at the reading, not at the current time', () => {
    const pace = paceOf(week(3.5, 50), now - 1.75 * DAY, now);
    expect(pace.projected).toBeCloseTo(200);
    expect(pace.elapsed).toBeCloseTo(50);
  });

  test('does not guess without enough data', () => {
    expect(paceOf(week(0.2, 10), now, now).state).toBe('early');
    expect(paceOf(week(3, null), now, now).state).toBe('unknown');
    expect(paceOf(week(7, 40), now, now).state).toBe('unknown'); // already reset
    expect(paceOf(week(0, 0), now, now).state).toBe('idle');
    expect(paceOf(week(3, 0), now, now).state).toBe('slow'); // running, but untouched
    expect(paceOf(week(3, 100), now, now).state).toBe('exhausted');
  });

  test('projects the last 24 hours separately, for windows older than a day', () => {
    // Half of the spend, so 20 of the 40 points, came in the last day; 3 days remain.
    const busy = week(4, 40, { usd: 10, recentUsd: 5 });
    expect(paceOf(busy, now, now).recentProjected).toBeCloseTo(100);
    expect(paceOf({ ...busy, usd: 0 }, now, now).recentProjected).toBeNull();
    expect(
      paceOf({ ...busy, windowMs: 5 * HOUR, resetAtMs: now + HOUR }, now, now).recentProjected
    ).toBeNull();
  });

  test('values a full window only once the used share is meaningful', () => {
    expect(fullWindowUsd(week(3, 25, { usd: 50 }))).toBe(200);
    expect(fullWindowUsd(week(3, 0.4, { usd: 1 }))).toBeNull();
    expect(fullWindowUsd(week(3, 25))).toBeNull();
  });
});

const zone = 'America/Argentina/Buenos_Aires';
const hourOf = (at: string, usd: number, provider = 'claude') => ({
  atMs: Date.parse(at),
  provider,
  requests: 1,
  tokens: usd * 1000,
  usd,
});
const activity = (first: string, hourly: ReturnType<typeof hourOf>[]) => ({
  timeZone: zone,
  generatedAtMs: now,
  hourlyFromMs: now - 27 * DAY,
  firstEventAtMs: Date.parse(first),
  hourly,
});

describe('activity', () => {
  test('uses the viewer time zone for days and hours', () => {
    expect(localHour(Date.parse('2026-12-23T02:00:00Z'), zone)).toEqual({
      date: '2026-12-22',
      weekday: 1,
      hour: 23,
    });
    const days = dailyUsage(
      activity('2026-12-21T12:00:00Z', [
        hourOf('2026-12-23T02:00:00Z', 4),
        hourOf('2026-12-23T04:00:00Z', 1),
        hourOf('2026-12-23T04:00:00Z', 2, 'codex'),
      ]),
      'usd',
      14
    );
    // Nothing before the first record: those days are unknown, not zero.
    expect(days.map(({ date, total }) => [date, total])).toEqual([
      ['2026-12-21', 0],
      ['2026-12-22', 4],
      ['2026-12-23', 3],
    ]);
    expect(days[2].byProvider.get('codex')).toBe(2);
  });

  test('averages each hour over the times it was recorded', () => {
    const pattern = activityPattern(
      activity('2026-12-14T12:00:00Z', [
        hourOf('2026-12-14T17:00:00Z', 2), // Monday 14:00, first time
        hourOf('2026-12-21T17:00:00Z', 6), // Monday 14:00, second time
        hourOf('2026-12-22T18:00:00Z', 5), // Tuesday 15:00; also idle on the 15th
      ]),
      'usd'
    );
    expect(pattern.rows[0][14].average).toBe(4);
    expect(pattern.rows[1][15].average).toBe(2.5);
    expect(pattern.rows[2][3].average).toBe(0);
    expect(pattern.peak).toMatchObject({ weekday: 0, hour: 14, average: 4 });
    expect(pattern.busiestStart).toBe(13);
    expect(pattern.busiestShare).toBe(1);
  });

  test('keeps hours that were never recorded apart from idle ones', () => {
    const pattern = activityPattern(
      activity('2026-12-23T12:00:00Z', [hourOf('2026-12-23T12:00:00Z', 1)]),
      'usd'
    );
    expect(pattern.rows[2][10].average).toBe(0);
    expect(pattern.rows[2][20].average).toBeNull();
    expect(pattern.rows[5][10].average).toBeNull();
  });

  test('projects the month from recorded days only', () => {
    const month = {
      usd: 50,
      requests: 0,
      failedRequests: 0,
      tokens: 0,
      cacheReadTokens: 0,
      priceCoverage: 1,
    };
    const base = { timeZone: zone, generatedAtMs: now, month };
    // Ten a day over five recorded days, with 8.5 days of December left.
    expect(projectMonth({ ...base, firstEventAtMs: now - 5 * DAY })).toBeCloseTo(135);
    expect(projectMonth({ ...base, firstEventAtMs: now - HOUR })).toBeNull();
    expect(projectMonth({ ...base, firstEventAtMs: null })).toBeNull();
  });

  test('has no change to report against nothing', () => {
    expect(changePercent(15, 10)).toBe(50);
    expect(changePercent(15, 0)).toBeNull();
  });
});

// Components read the real clock, so what they render is dated from it.
const current = Date.now();
const iso = (offset: number) => new Date(current + offset).toISOString();
const usage = { requests: 10, tokens: 1000, cache_read_tokens: 900, usd: 12.5, price_coverage: 1 };
const raw = {
  generated_at: iso(0),
  timezone: zone,
  first_event_at: iso(-20 * DAY),
  hourly_from: iso(-27 * DAY),
  spend: {
    today: usage,
    yesterday_same_time: { ...usage, usd: 10 },
    last_7_days: { ...usage, usd: 100 },
    previous_7_days: { ...usage, usd: 200 },
    month: usage,
  },
  hourly: [{ at: iso(-HOUR), provider: 'claude', requests: 3, tokens: 500, usd: 5 }],
  models: [{ provider: 'claude', model: 'claude-test', ...usage }],
  accounts: [
    {
      auth_index: 'idx-codex',
      observed_at: iso(-60_000),
      windows: [
        {
          window_seconds: 604800,
          used_percent: 90,
          reset_at: iso(3 * DAY),
          usd: 45,
          recent_usd: 9,
        },
        { window_seconds: 18000, used_percent: 0, reset_at: iso(5 * HOUR - 60_000), usd: 0 },
      ],
    },
  ],
};

describe('usage overview', () => {
  test('rejects answers that are not an overview', () => {
    expect(() => parseUsageOverview('<!doctype html>')).toThrow();
    expect(() => parseUsageOverview({ generated_at: iso(0) })).toThrow();
    expect(parseUsageOverview({ generated_at: iso(0), spend: {} }).accounts.size).toBe(0);
  });

  test('orders windows from short to long and drops malformed ones', () => {
    const parsed = parseUsageOverview({
      ...raw,
      accounts: [
        { ...raw.accounts[0], windows: [...raw.accounts[0].windows, { used_percent: 5 }] },
      ],
    });
    expect(parsed.accounts.get('idx-codex')!.windows.map(({ windowMs }) => windowMs)).toEqual([
      5 * HOUR,
      7 * DAY,
    ]);
  });
});

describe('usage dashboard', () => {
  const language = i18n.language;
  beforeAll(() => i18n.changeLanguage('en'));
  afterAll(() => i18n.changeLanguage(language));

  const files = [
    {
      name: 'secret-person@example.com.json',
      id: 'codex-a',
      type: 'codex',
      authIndex: 'idx-codex',
    },
    { name: 'off.json', id: 'claude-a', type: 'claude', authIndex: 'idx-off', disabled: true },
  ];
  const render = (credits: number) =>
    renderToStaticMarkup(
      createElement(
        MemoryRouter,
        null,
        createElement(UsageDashboard, {
          data: parseUsageOverview(raw),
          files: files as never,
          scheduler: parseSchedulerStatus({
            accounts: [{ auth_id: 'codex-a', reset_credits_available_count: credits }],
          }),
          connected: true,
          stale: false,
          onObserve: async () => undefined,
        })
      )
    );
  const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

  test('shows spending, what is left, the pace and the resets together', () => {
    const page = text(render(2));
    expect(page).toContain('$12.50');
    expect(page).toContain('+25% vs yesterday at this time');
    expect(page).toContain('-50% vs the 7 days before');
    expect(page).toContain('10% left');
    expect(page).toContain('Runs out early');
    expect(page).toContain('$45.00 of about $50.00');
    expect(page).toContain('Not started');
    expect(page).toContain('Resets left: 2');
    expect(page).toContain('Busiest from');
  });

  test('disables the reset once none are left', () => {
    const button = (html: string) => html.match(/<button[^>]*title="[^"]*"[^>]*>/g)!.join('');
    expect(button(render(2))).not.toContain('disabled=""');
    expect(button(render(0))).toContain('disabled=""');
    expect(text(render(0))).toContain('No resets left');
  });

  test('labels accounts by number, never by file or address', () => {
    const html = render(1);
    expect(html).toContain('Codex 01');
    expect(html).toContain('Claude 01');
    expect(html).not.toContain('example.com');
  });
});
