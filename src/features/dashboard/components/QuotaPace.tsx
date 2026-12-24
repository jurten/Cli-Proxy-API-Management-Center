import { useMemo } from 'react';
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
import { fullWindowUsd, paceOf, type Pace, type PaceState } from '../pace';
import { formatMoment, formatShare, formatSpan, formatUsd } from '../usageFormat';
import { providerLabel } from '../utils';
import page from '../dashboard.module.scss';
import { ClaudeResetAction, CodexResetAction } from './QuotaResetAction';
import styles from './Usage.module.scss';

const GLYPHS: Record<PaceState, string> = {
  fast: '↑',
  exhausted: '×',
  steady: '→',
  slow: '↓',
  early: '·',
  idle: '·',
  unknown: '·',
};

function WindowRow({
  window,
  pace,
  timeZone,
}: {
  window: UsageWindow;
  pace: Pace;
  timeZone: string;
}) {
  const { t, i18n } = useTranslation();
  const now = useNow();
  const language = i18n.language;
  const { state, used, elapsed, projected, recentProjected, runsOutAtMs, resetAtMs } = pace;
  const label = t(window.windowMs > DAY_MS ? 'dashboard.pace_week' : 'dashboard.pace_short');
  const share = (value: number) => formatShare(value, language);
  const total = fullWindowUsd(window);

  let detail: string | null = null;
  if (state === 'fast' && runsOutAtMs !== null && resetAtMs !== null) {
    detail = t('dashboard.pace_fast_detail', {
      time: formatMoment(runsOutAtMs, language, timeZone),
      duration: formatSpan(resetAtMs - runsOutAtMs, t),
    });
  } else if (state === 'steady' && projected !== null) {
    detail = t('dashboard.pace_steady_detail', { percent: share(Math.min(100, projected)) });
  } else if (state === 'slow' && projected !== null) {
    detail = t('dashboard.pace_slow_detail', { percent: share(100 - projected) });
  } else if (state === 'idle') {
    detail = t('dashboard.pace_idle_detail');
  }

  return (
    <li className={styles.window} data-pace={state}>
      <span className={styles.windowLabel}>{label}</span>
      <div className={styles.windowUse}>
        <div
          className={styles.track}
          role="progressbar"
          aria-label={t('dashboard.pace_used', { window: label })}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={used === null ? undefined : Math.round(used)}
        >
          <span className={styles.fill} style={{ width: `${used ?? 0}%` }} />
          {elapsed !== null && (
            <span className={styles.marker} style={{ left: `${elapsed}%` }} aria-hidden="true" />
          )}
        </div>
        {state !== 'unknown' && (
          <span className={styles.note}>
            {total === null
              ? t('dashboard.pace_spent', { amount: formatUsd(window.usd, language) })
              : t('dashboard.pace_spent_of', {
                  amount: formatUsd(window.usd, language),
                  total: formatUsd(total, language),
                })}
          </span>
        )}
      </div>
      <strong className={styles.left}>
        {used === null
          ? '—'
          : t('dashboard.pace_left', { percent: share(Math.max(0, 100 - used)) })}
      </strong>
      <div className={styles.verdict}>
        <strong>
          <span className={styles.glyph} aria-hidden="true">
            {GLYPHS[state]}
          </span>
          {t(`dashboard.pace_${state}`)}
        </strong>
        {detail && <span>{detail}</span>}
        {recentProjected !== null && (
          <span className={styles.note}>
            {t('dashboard.pace_recent', { percent: share(recentProjected) })}
          </span>
        )}
      </div>
      <div className={styles.resetTime}>
        {resetAtMs !== null && state !== 'idle' && (
          <>
            <span>
              {t('dashboard.pace_reset_in', { duration: formatSpan(resetAtMs - now, t) })}
            </span>
            <span className={styles.note}>{formatMoment(resetAtMs, language, timeZone)}</span>
          </>
        )}
      </div>
    </li>
  );
}

type Props = {
  files: AuthFileItem[];
  data: UsageOverview;
  scheduler: SchedulerQuota | null;
  connected: boolean;
  /** Reads quota again at the providers, then reloads the overview. */
  onObserve: () => Promise<void>;
};

export function QuotaPace({ files, data, scheduler, connected, onObserve }: Props) {
  const { t } = useTranslation();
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
      {rows.length === 0 ? (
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
                      <WindowRow
                        key={window.windowMs}
                        window={window}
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
        </ul>
      )}
    </section>
  );
}
