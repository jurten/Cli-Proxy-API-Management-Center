import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { UsageOverview } from '@/services/api/usageOverview';
import { activityPattern, BUSIEST_HOURS, type HeatCell, type UsageMetric } from '../activity';
import { formatHour, formatMetric, formatShare, formatWeekday } from '../usageFormat';
import styles from './Usage.module.scss';

export function ActivityHeatmap({ data, metric }: { data: UsageOverview; metric: UsageMetric }) {
  const { t, i18n } = useTranslation();
  const [active, setActive] = useState<HeatCell | null>(null);
  const language = i18n.language;
  const pattern = useMemo(() => activityPattern(data, metric), [data, metric]);
  const { rows, max, peak, busiestStart, busiestShare } = pattern;
  const describe = (cell: HeatCell) =>
    cell.average === null
      ? t('dashboard.activity_none')
      : t('dashboard.activity_average', { value: formatMetric(cell.average, metric, language) });

  if (peak === null || busiestStart === null) {
    return <p className={styles.empty}>{t('dashboard.usage_empty')}</p>;
  }

  return (
    <>
      <p className={styles.finding}>
        <strong>
          {t('dashboard.activity_summary', {
            start: formatHour(busiestStart),
            end: formatHour(busiestStart + BUSIEST_HOURS),
            percent: formatShare(busiestShare * 100, language),
          })}
        </strong>
        <span className={styles.note}>
          {t('dashboard.activity_peak', {
            day: formatWeekday(peak.weekday, language, 'long'),
            hour: formatHour(peak.hour),
            value: formatMetric(peak.average ?? 0, metric, language),
          })}
        </span>
      </p>
      <div className={styles.heatWrap} onMouseLeave={() => setActive(null)}>
        <table className={styles.heat} aria-label={t('dashboard.activity_title')}>
          <thead>
            <tr>
              <td />
              {rows[0].map(({ hour }) => (
                <th key={hour} scope="col" aria-label={formatHour(hour)}>
                  {hour % 6 === 0 ? String(hour).padStart(2, '0') : ''}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, weekday) => (
              <tr key={weekday}>
                <th scope="row">{formatWeekday(weekday, language)}</th>
                {row.map((cell) => (
                  <td
                    key={cell.hour}
                    data-empty={cell.average === null || undefined}
                    data-active={
                      (active?.weekday === weekday && active.hour === cell.hour) || undefined
                    }
                    style={
                      cell.average
                        ? // Square root keeps ordinary hours visible beside one extreme peak.
                          ({
                            '--heat': `${10 + 90 * Math.sqrt(cell.average / max)}%`,
                          } as React.CSSProperties)
                        : undefined
                    }
                    onMouseEnter={() => setActive(cell)}
                    onClick={() => setActive(cell)}
                  >
                    <span>{describe(cell)}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {active && (
          <div
            className={styles.tooltip}
            aria-hidden="true"
            style={{
              bottom: 'auto',
              top: `${((active.weekday + 2) / 8) * 100}%`,
              left: `${((active.hour + 2) / 25.5) * 100}%`,
              transform: `translateX(-${((active.hour + 0.5) / 24) * 100}%)`,
            }}
          >
            <b>
              {formatWeekday(active.weekday, language, 'long')} {formatHour(active.hour)}
            </b>
            <span>{describe(active)}</span>
          </div>
        )}
      </div>
      <div className={styles.scale} aria-hidden="true">
        {t('dashboard.activity_less')}
        {[0, 0.25, 0.5, 0.75, 1].map((step) => (
          <i key={step} style={{ '--heat': `${step * 100}%` } as React.CSSProperties} />
        ))}
        {t('dashboard.activity_more')}
      </div>
    </>
  );
}
