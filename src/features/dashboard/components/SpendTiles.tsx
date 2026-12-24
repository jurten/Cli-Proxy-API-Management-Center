import { useTranslation } from 'react-i18next';
import type { UsageOverview } from '@/services/api/usageOverview';
import { formatCompactNumber } from '@/utils/format';
import { DAY_MS } from '@/utils/time/durations';
import { changePercent, projectMonth } from '../activity';
import { formatChange, formatShare, formatUsd } from '../usageFormat';
import page from '../dashboard.module.scss';
import styles from './Usage.module.scss';

export function SpendTiles({ data }: { data: UsageOverview }) {
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const { today, yesterdaySameTime, last7Days, previous7Days, month, generatedAtMs } = data;
  const recordedMs = data.firstEventAtMs === null ? 0 : generatedAtMs - data.firstEventAtMs;

  const comparison = (key: string, current: number, previous: number, neededMs: number) => {
    // Without the full earlier period, any change would only reflect missing history.
    const change = recordedMs >= neededMs ? changePercent(current, previous) : null;
    return change === null
      ? t('dashboard.usage_no_comparison')
      : t(key, { change: formatChange(change, language) });
  };
  const monthEnd = projectMonth(data);
  const cached = last7Days.tokens > 0 ? (last7Days.cacheReadTokens / last7Days.tokens) * 100 : null;

  const tiles = [
    {
      label: t('dashboard.usage_today'),
      value: formatUsd(today.usd, language),
      note: comparison(
        'dashboard.usage_vs_yesterday',
        today.usd,
        yesterdaySameTime.usd,
        2 * DAY_MS
      ),
    },
    {
      label: t('dashboard.usage_week'),
      value: formatUsd(last7Days.usd, language),
      note: comparison('dashboard.usage_vs_week', last7Days.usd, previous7Days.usd, 14 * DAY_MS),
    },
    {
      label: t('dashboard.usage_month'),
      value: formatUsd(month.usd, language),
      note:
        monthEnd === null
          ? t('dashboard.usage_no_comparison')
          : t('dashboard.usage_month_pace', { amount: formatUsd(monthEnd, language) }),
    },
    {
      label: t('dashboard.usage_tokens'),
      value: formatCompactNumber(last7Days.tokens),
      note:
        cached === null
          ? t('dashboard.usage_no_comparison')
          : t('dashboard.usage_cached', { percent: formatShare(cached, language) }),
    },
  ];

  return (
    <div className={page.statsRow}>
      {tiles.map((tile) => (
        <article key={tile.label} className={page.statTile}>
          <span className={page.statLabel}>{tile.label}</span>
          <strong className={page.statValue}>{tile.value}</strong>
          <span className={styles.note}>{tile.note}</span>
        </article>
      ))}
    </div>
  );
}
