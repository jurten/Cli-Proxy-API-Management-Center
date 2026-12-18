import { describe, expect, test } from 'bun:test';
import { parseSchedulerStatus } from '../src/services/api/schedulerQuota';
import { pickBalance } from '../src/features/dashboard/remaining';

const now = Date.parse('2026-12-18T12:00:00Z');
const iso = (offsetMs: number) => new Date(now + offsetMs).toISOString();
const hour = 3600_000;

const status = {
  generated_at: iso(0),
  claude_accounts: [
    {
      auth_index: 'idx-1',
      observed_at: iso(-10 * 60_000),
      five_hour: { remaining_percent: 60, reset_at: iso(hour) },
      long_window: { remaining_percent: 0, exhausted: true, reset_at: iso(48 * hour) },
    },
    {
      auth_index: 'idx-2',
      observed_at: iso(-hour),
      five_hour: { remaining_percent: 10, reset_at: iso(-60_000) },
      long_window: { missing: true, reset_at: '0001-01-01T00:00:00Z' },
    },
    { observed_at: iso(0), five_hour: { remaining_percent: 50 } },
  ],
  accounts: [
    {
      auth_id: 'codex-a',
      cache_age_seconds: 120,
      five_hour: { remaining_percent: 75, reset_at: iso(2 * hour) },
      long_window: { remaining_percent: 40, reset_at: iso(72 * hour) },
    },
  ],
};

describe('scheduler quota', () => {
  const parsed = parseSchedulerStatus(status, now);

  test('parses Claude readings by auth index and drops entries without one', () => {
    expect([...parsed.byIndex.keys()]).toEqual(['idx-1', 'idx-2']);
    const first = parsed.byIndex.get('idx-1')!;
    expect(first.fiveHour).toEqual({ remaining: 60, resetAtMs: now + hour });
    expect(first.week.remaining).toBe(0);
    expect(first.observedAtMs).toBe(now - 10 * 60_000);
  });

  test('hides expired and missing windows', () => {
    const second = parsed.byIndex.get('idx-2')!;
    expect(second.fiveHour.remaining).toBeNull();
    expect(second.week).toEqual({ remaining: null, resetAtMs: null });
  });

  test('derives Codex observation time from cache age', () => {
    const codex = parsed.byId.get('codex-a')!;
    expect(codex.observedAtMs).toBe(now - 120_000);
    expect(codex.week.remaining).toBe(40);
  });

  test('tolerates malformed payloads', () => {
    expect(parseSchedulerStatus(null).byIndex.size).toBe(0);
    expect(parseSchedulerStatus({ accounts: 'x' as unknown }).byId.size).toBe(0);
  });
});

describe('pickBalance', () => {
  const reading = parseSchedulerStatus(status, now).byIndex.get('idx-1');
  const panel = (usedPercent: number, observedAt: string | null) => ({
    status: 'success' as const,
    observedAt,
    windows: [{ id: 'five-hour', label: '5h', usedPercent, periodHours: 5, resetAtMs: now + hour }],
  });

  test('falls back to the scheduler when the panel has nothing', () => {
    expect(pickBalance(undefined, reading, 5, now)).toEqual({
      value: 60,
      resetAtMs: now + hour,
      source: 'scheduler',
    });
  });

  test('prefers the newer reading', () => {
    const fresh = panel(20, iso(-60_000)) as never;
    const old = panel(20, iso(-hour)) as never;
    expect(pickBalance(fresh, reading, 5, now).source).toBe('panel');
    expect(pickBalance(fresh, reading, 5, now).value).toBe(80);
    expect(pickBalance(old, reading, 5, now)).toMatchObject({ value: 60, source: 'scheduler' });
  });

  test('reports nothing when neither source has data', () => {
    expect(pickBalance(undefined, undefined, 168, now)).toEqual({
      value: null,
      resetAtMs: null,
      source: null,
    });
  });
});
