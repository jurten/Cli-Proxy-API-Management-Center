import { useCallback, useEffect, useRef, useState } from 'react';
import { useInterval } from '@/hooks/useInterval';
import { usageOverviewApi, type UsageOverview } from '@/services/api/usageOverview';
import { MINUTE_MS } from '@/utils/time/durations';

export interface UsageOverviewState {
  /** Null until the first answer, and for gateways without the usage plugin. */
  data: UsageOverview | null;
  /** True until the first request of this connection settles. */
  loading: boolean;
  /** The latest refresh failed, so `data` is older than it should be. */
  stale: boolean;
}

const INITIAL: UsageOverviewState = { data: null, loading: true, stale: false };

/** Loads the usage plugin's overview and keeps it current while the tab is visible. */
export function useUsageOverview(connected: boolean, apiBase: string) {
  const session = connected && apiBase ? apiBase : '';
  const [sample, setSample] = useState<{ session: string; state: UsageOverviewState } | null>(null);
  const request = useRef(0);

  const reload = useCallback(
    async (observe = false) => {
      if (!session) return;
      const id = ++request.current;
      const settle = (next: (previous: UsageOverviewState) => UsageOverviewState) => {
        if (id !== request.current) return;
        setSample((previous) => ({
          session,
          state: next(previous?.session === session ? previous.state : INITIAL),
        }));
      };
      try {
        // Quota tracking can be switched off; the rest of the overview still works.
        if (observe) await usageOverviewApi.observeQuota(session).catch(() => undefined);
        const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
        const data = await usageOverviewApi.get(session, zone);
        settle(() => ({ data, loading: false, stale: false }));
      } catch {
        settle(({ data }) => ({ data, loading: false, stale: data !== null }));
      }
    },
    [session]
  );

  useEffect(() => {
    void reload();
    return () => {
      request.current += 1;
    };
  }, [reload]);

  useInterval(
    () => {
      if (!document.hidden) void reload();
    },
    session ? MINUTE_MS : null
  );

  return { ...(sample && sample.session === session ? sample.state : INITIAL), reload };
}
