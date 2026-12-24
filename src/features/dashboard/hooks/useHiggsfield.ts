import { useCallback, useEffect, useRef, useState } from 'react';
import { useInterval } from '@/hooks/useInterval';
import { higgsfieldApi, type HiggsfieldAccount } from '@/services/api/higgsfield';
import { MINUTE_MS } from '@/utils/time/durations';

export interface HiggsfieldState {
  data: HiggsfieldAccount | null;
  /** The host has Higgsfield, but its latest reading failed. */
  failed: boolean;
}

const INITIAL: HiggsfieldState = { data: null, failed: false };
/** The host re-reads the account at most this often. */
const REFRESH_MS = 5 * MINUTE_MS;

/** Higgsfield credits from the host; stays empty on gateways that do not offer them. */
export function useHiggsfield(connected: boolean, apiBase: string) {
  const session = connected && apiBase ? apiBase : '';
  const [sample, setSample] = useState<{ session: string; state: HiggsfieldState } | null>(null);
  const request = useRef(0);

  const reload = useCallback(async () => {
    if (!session) return;
    const id = ++request.current;
    try {
      const data = await higgsfieldApi.account(session);
      if (id === request.current) setSample({ session, state: { data, failed: false } });
    } catch (error) {
      if (id !== request.current) return;
      const unreadable = (error as { status?: number }).status === 502;
      setSample((previous) => {
        const data = previous?.session === session ? previous.state.data : null;
        return { session, state: { data, failed: unreadable || data !== null } };
      });
    }
  }, [session]);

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
    session ? REFRESH_MS : null
  );

  return { ...(sample && sample.session === session ? sample.state : INITIAL), reload };
}
