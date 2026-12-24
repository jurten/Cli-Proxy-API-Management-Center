import { useCallback, useEffect, useState } from 'react';
import { schedulerQuotaApi, type SchedulerQuota } from '@/services/api/schedulerQuota';
import type { AuthFileItem } from '@/types';

/** The scheduler plugin's background readings, reloaded with the credential list. */
export function useSchedulerQuota(
  connected: boolean,
  apiBase: string,
  files: AuthFileItem[] | null
) {
  const [scheduler, setScheduler] = useState<SchedulerQuota | null>(null);
  const reload = useCallback(async () => {
    if (!connected || !apiBase) return setScheduler(null);
    try {
      setScheduler(await schedulerQuotaApi.status(apiBase));
    } catch {
      // Scheduler plugin missing or disabled: the panel's own readings still work.
      setScheduler(null);
    }
  }, [connected, apiBase]);

  useEffect(() => {
    void reload();
  }, [reload, files]);

  return { scheduler, reload };
}
