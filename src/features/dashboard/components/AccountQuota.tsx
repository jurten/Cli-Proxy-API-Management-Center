import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { isRuntimeOnlyAuthFile } from '@/features/authFiles/constants';
import { useQuotaBatchLoader } from '@/features/quota/hooks/useQuotaBatchLoader';
import { classifyQuotaFiles } from '@/features/quota/logic';
import { useAuthStore, useQuotaStore } from '@/stores';
import { schedulerQuotaApi, type SchedulerQuota } from '@/services/api/schedulerQuota';
import type { AuthFileItem } from '@/types';
import { pickBalance, type Balance as BalanceValue } from '../remaining';
import { getQuotaCacheKey } from '@/utils/quota/identity';
import { providerIdOfAuthFile } from '../hooks/useDashboardOverview';
import { providerLabel } from '../utils';
import styles from '../dashboard.module.scss';

function Balance({ balance }: { balance: BalanceValue }) {
  const { t, i18n } = useTranslation();
  const { value, resetAtMs, source } = balance;
  if (value === null) return <td className={styles.muted}>—</td>;
  const label =
    value > 0 && value < 0.1
      ? '<0.1%'
      : (value / 100).toLocaleString(i18n.language, { style: 'percent', maximumFractionDigits: 1 });
  const title = [
    source === 'scheduler'
      ? t('dashboard.quota_source_scheduler')
      : t('dashboard.quota_source_panel'),
    resetAtMs
      ? t('dashboard.quota_resets', {
          time: new Date(resetAtMs).toLocaleString(i18n.language, {
            dateStyle: 'short',
            timeStyle: 'short',
          }),
        })
      : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <td title={title}>
      <div className={styles.balance + (value === 0 ? ' ' + styles.critical : '')}>
        <i aria-hidden="true">
          <b style={{ width: value + '%' }} />
        </i>
        <span>{label}</span>
      </div>
    </td>
  );
}

type Props = { files: AuthFileItem[] | null; error: boolean; connected: boolean };

export function AccountQuota({ files, error, connected }: Props) {
  const { t } = useTranslation();
  const claude = useQuotaStore((state) => state.claudeQuota);
  const codex = useQuotaStore((state) => state.codexQuota);
  const { batchLoading, loadQuota } = useQuotaBatchLoader();
  const apiBase = useAuthStore((state) => state.apiBase);
  const [scheduler, setScheduler] = useState<SchedulerQuota | null>(null);
  const [now, setNow] = useState(Date.now);

  const loadScheduler = useCallback(async () => {
    if (!connected || !apiBase) return setScheduler(null);
    try {
      setScheduler(await schedulerQuotaApi.status(apiBase));
    } catch {
      // Scheduler plugin missing or disabled: fall back to the panel's own cache.
      setScheduler(null);
    }
  }, [connected, apiBase]);

  useEffect(() => {
    void loadScheduler();
  }, [loadScheduler, files]);
  const targets = useMemo(
    () =>
      classifyQuotaFiles(files ?? []).filter(
        ({ file, type }) =>
          (type === 'claude' || type === 'codex') && !isRuntimeOnlyAuthFile(file) && !file.disabled
      ),
    [files]
  );
  const rows = useMemo(() => {
    const counters = new Map<string, number>();
    const eligible = new Map(targets.map(({ file, type }) => [file, type]));
    return (files ?? []).map((file) => {
      const id = providerIdOfAuthFile(file);
      const index = (counters.get(id) ?? 0) + 1;
      counters.set(id, index);
      const type = eligible.get(file);
      const key = getQuotaCacheKey(file);
      const snapshot = type === 'claude' ? claude[key] : type === 'codex' ? codex[key] : undefined;
      const reading =
        type === 'claude' && file.authIndex != null
          ? scheduler?.byIndex.get(String(file.authIndex))
          : type === 'codex' && file.id
            ? scheduler?.byId.get(String(file.id))
            : undefined;
      return { file, id, index, snapshot, reading };
    });
  }, [files, targets, claude, codex, scheduler]);

  useEffect(() => {
    const resets = rows.flatMap(({ snapshot, reading }) => [
      ...(snapshot?.windows.map((w) => w.resetAtMs ?? 0) ?? []),
      reading?.fiveHour.resetAtMs ?? 0,
      reading?.week.resetAtMs ?? 0,
    ]);
    const next = resets.reduce((min, time) => (time > now ? Math.min(time, min) : min), Infinity);
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(
      () => setNow(Date.now()),
      Math.min(2147483647, Math.max(1, next - Date.now()))
    );
    return () => clearTimeout(timer);
  }, [rows, now]);

  return (
    <section className={styles.accounts}>
      <div className={styles.tools}>
        <h2 id="account-quota">{t('dashboard.account_quota')}</h2>
        <Link to="/auth-files">{t('dashboard.health_link')}</Link>
        <Link to="/quota">{t('nav.quota_management')}</Link>
        <Button
          size="sm"
          variant="secondary"
          disabled={!connected || !targets.length}
          loading={batchLoading}
          onClick={() => void Promise.allSettled([loadQuota(targets), loadScheduler()])}
        >
          {t('auth_files.quota_refresh_single')}
        </Button>
      </div>
      {!rows.length ? (
        <div role="status" className={styles.muted}>
          {!connected
            ? t('common.disconnected')
            : error
              ? t('common.error')
              : !files
                ? t('common.loading')
                : t('dashboard.health_empty')}
        </div>
      ) : (
        <div className={styles.rows}>
          <table aria-labelledby="account-quota">
            <thead>
              <tr>
                <th scope="col">{t('dashboard.account')}</th>
                <th scope="col">{t('common.status')}</th>
                <th scope="col">{t('dashboard.short_left')}</th>
                <th scope="col">{t('dashboard.week_left')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ file, id, index, snapshot, reading }) => (
                <tr key={id + ':' + index}>
                  <th scope="row">
                    {providerLabel(id, t('dashboard.provider_unknown'))}{' '}
                    {String(index).padStart(2, '0')}
                  </th>
                  <td
                    className={
                      file.disabled ? styles.muted : file.unavailable ? styles.critical : undefined
                    }
                  >
                    {file.disabled
                      ? t('dashboard.health_disabled')
                      : file.unavailable
                        ? t('dashboard.health_unavailable')
                        : t('dashboard.health_active')}
                  </td>
                  {snapshot?.status === 'loading' || (snapshot?.status === 'error' && !reading) ? (
                    <td colSpan={2}>
                      {t(snapshot.status === 'loading' ? 'common.loading' : 'common.error')}
                    </td>
                  ) : (
                    <>
                      <Balance balance={pickBalance(snapshot, reading, 5, now)} />
                      <Balance balance={pickBalance(snapshot, reading, 168, now)} />
                    </>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
