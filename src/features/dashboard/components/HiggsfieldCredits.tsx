import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useNow } from '@/hooks/useNow';
import { InfoTip } from '@/components/ui/Tooltip';
import type { HiggsfieldAccount } from '@/services/api/higgsfield';
import { summarizeCredits, type CreditUse } from '../higgsfield';
import { DAY_MS } from '@/utils/time/durations';
import { formatShare } from '../usageFormat';
import page from '../dashboard.module.scss';
import { HiggsfieldQuota } from './HiggsfieldQuota';
import styles from './Usage.module.scss';

const ROWS = 8;

type Props = {
  data: HiggsfieldAccount | null;
  failed: boolean;
  timeZone?: string;
  /** Show the quota here when the page has no quota and pace list to hold it. */
  showQuota?: boolean;
};

export function HiggsfieldCredits({ data, failed, timeZone, showQuota = false }: Props) {
  const { t, i18n } = useTranslation();
  const now = useNow();
  const language = i18n.language;
  const zone = timeZone ?? (Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
  const summary = useMemo(() => data && summarizeCredits(data, zone), [data, zone]);

  if (!data && !failed) return null;

  const credits = (value: number) => value.toLocaleString(language, { maximumFractionDigits: 2 });
  const generations = (use: CreditUse) =>
    t('dashboard.higgsfield_count', { value: use.generations.toLocaleString(language) });
  const time =
    data &&
    new Date(data.generatedAtMs).toLocaleTimeString(language, {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: zone,
    });
  const date = (atMs: number) =>
    new Date(atMs).toLocaleDateString(language, { day: 'numeric', month: 'short', timeZone: zone });
  const cycle = summary?.cycle;
  const daysLeft =
    data && cycle ? (cycle.resetAtMs - Math.max(now, data.generatedAtMs)) / DAY_MS : 0;
  const plan = data?.plan ? data.plan[0].toUpperCase() + data.plan.slice(1) : '';
  const tiles =
    data && summary
      ? [
          {
            label: t('dashboard.higgsfield_left'),
            value: credits(data.credits),
            note: plan && t('dashboard.higgsfield_plan', { plan }),
          },
          {
            label: t('dashboard.usage_today'),
            value: credits(summary.today.credits),
            note: generations(summary.today),
          },
          {
            label: t('dashboard.higgsfield_rate'),
            value: credits(Math.max(0, summary.last7Days.credits) / 7),
            note:
              daysLeft >= 1 && data.credits > 0
                ? t('dashboard.higgsfield_rate_lasts', { value: credits(data.credits / daysLeft) })
                : generations(summary.last7Days),
          },
          cycle
            ? {
                label: t('dashboard.higgsfield_cycle'),
                value: credits(cycle.credits),
                note: t('dashboard.higgsfield_since', { date: date(cycle.startMs) }),
              }
            : {
                label: t('dashboard.usage_month'),
                value: credits(summary.month.credits),
                note: summary.monthComplete
                  ? generations(summary.month)
                  : t('dashboard.higgsfield_since', { date: date(data.historyFromMs) }),
              },
        ]
      : [];

  return (
    <section className={page.accounts} aria-labelledby="higgsfield">
      <div className={page.tools}>
        <h2 id="higgsfield" className={styles.heading}>
          Higgsfield
          <InfoTip content={t('dashboard.higgsfield_note')} label="Higgsfield" />
        </h2>
        <span role="status" className={failed ? page.critical : undefined}>
          {time
            ? t(failed ? 'dashboard.usage_stale' : 'dashboard.usage_updated', { time })
            : t('dashboard.higgsfield_error')}
        </span>
      </div>
      {data && showQuota && (
        <ul className={styles.accountList}>
          <HiggsfieldQuota data={data} failed={failed} timeZone={zone} />
        </ul>
      )}
      {tiles.length > 0 && (
        <div className={page.statsRow}>
          {tiles.map((tile) => (
            <article key={tile.label} className={page.statTile}>
              <span className={page.statLabel}>{tile.label}</span>
              <strong className={page.statValue}>{tile.value}</strong>
              <span className={styles.note}>{tile.note}</span>
            </article>
          ))}
        </div>
      )}
      {summary && summary.models.length > 0 && (
        <article className={styles.chart}>
          <h3 id="higgsfield-models">{t('dashboard.models_title')}</h3>
          <div className={styles.scroll}>
            <table className={styles.table} aria-labelledby="higgsfield higgsfield-models">
              <thead>
                <tr>
                  <th scope="col">{t('dashboard.usage_model')}</th>
                  <th scope="col">{t('dashboard.higgsfield_credits')}</th>
                  <th scope="col">{t('dashboard.higgsfield_share')}</th>
                  <th scope="col">{t('dashboard.higgsfield_generations')}</th>
                </tr>
              </thead>
              <tbody>
                {summary.models.slice(0, ROWS).map((use) => {
                  const total = summary.last7Days.credits;
                  // A refund for an older generation can leave a model below zero.
                  const share =
                    total > 0 ? Math.min(100, Math.max(0, (use.credits / total) * 100)) : 0;
                  return (
                    <tr key={use.model}>
                      <th scope="row">{use.model}</th>
                      <td>{credits(use.credits)}</td>
                      <td>
                        <span className={styles.share}>
                          <i
                            data-series="other"
                            style={{ width: `${share}%` }}
                            aria-hidden="true"
                          />
                        </span>
                        <span className={styles.percent}>{formatShare(share, language)}</span>
                      </td>
                      <td>{use.generations.toLocaleString(language)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </article>
      )}
    </section>
  );
}
