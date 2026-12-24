import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { InfoTip } from '@/components/ui/Tooltip';
import type { SchedulerQuota } from '@/services/api/schedulerQuota';
import type { UsageOverview } from '@/services/api/usageOverview';
import type { AuthFileItem } from '@/types';
import type { UsageMetric } from '../activity';
import { formatShare } from '../usageFormat';
import page from '../dashboard.module.scss';
import { ActivityHeatmap } from './ActivityHeatmap';
import { DailyUsage } from './DailyUsage';
import { ModelUsage } from './ModelUsage';
import { QuotaPace } from './QuotaPace';
import { SpendTiles } from './SpendTiles';
import styles from './Usage.module.scss';

const METRICS: UsageMetric[] = ['usd', 'tokens', 'requests'];

type Props = {
  data: UsageOverview;
  files: AuthFileItem[] | null;
  scheduler: SchedulerQuota | null;
  connected: boolean;
  stale: boolean;
  onObserve: () => Promise<void>;
  extraQuota?: ReactNode;
};

/** Money first, then whether the quota will last, then where and when it went. */
export function UsageDashboard({
  data,
  files,
  scheduler,
  connected,
  stale,
  onObserve,
  extraQuota,
}: Props) {
  const { t, i18n } = useTranslation();
  const [metric, setMetric] = useState<UsageMetric>('usd');
  const { tokens, priceCoverage } = data.last7Days;
  const time = new Date(data.generatedAtMs).toLocaleTimeString(i18n.language, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: data.timeZone,
  });

  return (
    <>
      <section className={page.accounts} aria-labelledby="usage-spending">
        <div className={page.tools}>
          <h2 id="usage-spending" className={styles.heading}>
            {t('dashboard.usage_title')}
            <InfoTip content={t('dashboard.usage_note')} label={t('dashboard.usage_title')} />
          </h2>
          {tokens > 0 && priceCoverage < 0.995 && (
            <span>
              {t('dashboard.usage_unpriced', {
                percent: formatShare((1 - priceCoverage) * 100, i18n.language, 1),
              })}
            </span>
          )}
          <span role="status" className={stale ? page.critical : undefined}>
            {t(stale ? 'dashboard.usage_stale' : 'dashboard.usage_updated', { time })}
          </span>
        </div>
        <SpendTiles data={data} />
      </section>

      {files && (
        <QuotaPace
          files={files}
          data={data}
          scheduler={scheduler}
          connected={connected}
          onObserve={onObserve}
          extra={extraQuota}
        />
      )}

      <section className={page.accounts} aria-labelledby="usage-activity">
        <div className={page.tools}>
          <h2 id="usage-activity">{t('dashboard.usage_activity')}</h2>
          <div className={styles.metrics} role="group" aria-label={t('dashboard.metric_label')}>
            {METRICS.map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={metric === id}
                onClick={() => setMetric(id)}
              >
                {t(`dashboard.metric_${id}`)}
              </button>
            ))}
          </div>
        </div>
        <div className={styles.charts}>
          <article className={styles.chart}>
            <h3>{t('dashboard.daily_title')}</h3>
            <DailyUsage data={data} metric={metric} />
          </article>
          <article className={styles.chart}>
            <h3>{t('dashboard.activity_title')}</h3>
            <ActivityHeatmap data={data} metric={metric} />
          </article>
        </div>
        <article className={styles.chart}>
          <h3 id="usage-models">{t('dashboard.models_title')}</h3>
          <ModelUsage data={data} />
        </article>
      </section>
    </>
  );
}
