import { useMemo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { isRuntimeOnlyAuthFile } from '@/features/authFiles/constants';
import { useQuotaBatchLoader } from '@/features/quota/hooks/useQuotaBatchLoader';
import { classifyQuotaFiles } from '@/features/quota/logic';
import { useNow } from '@/hooks/useNow';
import type { SchedulerQuota } from '@/services/api/schedulerQuota';
import type { UsageOverview, UsageWindow } from '@/services/api/usageOverview';
import type { AuthFileItem } from '@/types';
import { normalizeAuthIndex } from '@/utils/authIndex';
import { DAY_MS } from '@/utils/time/durations';
import { providerIdOfAuthFile } from '../hooks/useDashboardOverview';
import { fullWindowUsd, paceOf } from '../pace';
import { formatUsd } from '../usageFormat';
import { providerLabel } from '../utils';
import page from '../dashboard.module.scss';
import { ClaudeResetAction, CodexResetAction } from './QuotaResetAction';
import { QuotaWindow } from './QuotaWindow';
import styles from './Usage.module.scss';

type Props = {
  files: AuthFileItem[];
  data: UsageOverview;
  scheduler: SchedulerQuota | null;
  connected: boolean;
  /** Reads quota again at the providers, then reloads the overview. */
  onObserve: () => Promise<void>;
  /** Accounts that are not gateway credentials, as list items. */
  extra?: ReactNode;
};

export function QuotaPace({ files, data, scheduler, connected, onObserve, extra }: Props) {
  const { t, i18n } = useTranslation();
  const now = useNow();
  const { batchLoading, loadQuota } = useQuotaBatchLoader();

  const targets = useMemo(
    () =>
      classifyQuotaFiles(files).filter(
        ({ file, type }) =>
          (type === 'claude' || type === 'codex') && !isRuntimeOnlyAuthFile(file) && !file.disabled
      ),
    [files]
  );
  const rows = useMemo(() => {
    const counters = new Map<string, number>();
    const types = new Map(targets.map(({ file, type }) => [file, type]));
    return files.map((file) => {
      const id = providerIdOfAuthFile(file);
      const index = (counters.get(id) ?? 0) + 1;
      counters.set(id, index);
      const authIndex = normalizeAuthIndex(file['auth_index'] ?? file.authIndex);
      const account = authIndex ? data.accounts.get(authIndex) : undefined;
      return {
        file,
        key: `${id}:${index}`,
        name: `${providerLabel(id, t('dashboard.provider_unknown'))} ${String(index).padStart(2, '0')}`,
        type: types.get(file),
        windows: (file.disabled ? [] : (account?.windows ?? [])).map((window) => ({
          window,
          // The minute clock can lag behind a reading that has just arrived.
          pace: paceOf(window, account?.observedAtMs ?? null, Math.max(now, data.generatedAtMs)),
        })),
      };
    });
  }, [files, targets, data, now, t]);

  const spent = (window: UsageWindow) => {
    const total = fullWindowUsd(window);
    const amount = formatUsd(window.usd, i18n.language);
    return total === null
      ? t('dashboard.pace_spent', { amount })
      : t('dashboard.pace_spent_of', { amount, total: formatUsd(total, i18n.language) });
  };
  const settle = () => void onObserve();

  return (
    <section className={page.accounts} aria-labelledby="quota-pace">
      <div className={page.tools}>
        <h2 id="quota-pace">{t('dashboard.pace_title')}</h2>
        <span className={styles.legend}>
          <i className={styles.legendMark} aria-hidden="true" />
          {t('dashboard.pace_marker')}
        </span>
        <Link to="/quota">{t('nav.quota_management')}</Link>
        <Button
          size="sm"
          variant="secondary"
          disabled={!connected || !targets.length}
          loading={batchLoading}
          onClick={() => void Promise.allSettled([loadQuota(targets), onObserve()])}
        >
          {t('auth_files.quota_refresh_single')}
        </Button>
      </div>
      {rows.length === 0 && !extra ? (
        <p className={page.muted}>{t('dashboard.health_empty')}</p>
      ) : (
        <ul className={styles.accountList}>
          {rows.map(({ file, key, name, type, windows }) => {
            const urgent = windows.some(
              ({ pace }) => pace.state === 'fast' || pace.state === 'exhausted'
            );
            const action = {
              file,
              name,
              urgent,
              disabled: !connected || isRuntimeOnlyAuthFile(file),
              onSettled: settle,
            };
            return (
              <li key={key} className={styles.account}>
                <header className={styles.accountHead}>
                  <h3>{name}</h3>
                  <span
                    className={file.unavailable && !file.disabled ? page.critical : styles.note}
                  >
                    {t(
                      file.disabled
                        ? 'dashboard.health_disabled'
                        : file.unavailable
                          ? 'dashboard.health_unavailable'
                          : 'dashboard.health_active'
                    )}
                  </span>
                  {type === 'codex' && (
                    <CodexResetAction
                      {...action}
                      scheduledCount={
                        file.id ? scheduler?.byId.get(String(file.id))?.resetCredits : null
                      }
                    />
                  )}
                  {type === 'claude' && <ClaudeResetAction {...action} />}
                </header>
                {windows.length > 0 ? (
                  <ul className={styles.windows}>
                    {windows.map(({ window, pace }) => (
                      <QuotaWindow
                        key={window.windowMs}
                        label={t(
                          window.windowMs > DAY_MS ? 'dashboard.pace_week' : 'dashboard.pace_short'
                        )}
                        spent={spent(window)}
                        pace={pace}
                        timeZone={data.timeZone}
                      />
                    ))}
                  </ul>
                ) : (
                  !file.disabled && <p className={styles.note}>{t('dashboard.pace_unknown')}</p>
                )}
              </li>
            );
          })}
          {extra}
        </ul>
      )}
    </section>
  );
}
