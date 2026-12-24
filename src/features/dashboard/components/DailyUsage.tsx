import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Collapsible } from '@/components/ui/Collapsible';
import type { UsageOverview } from '@/services/api/usageOverview';
import { dailyUsage, type UsageDay, type UsageMetric } from '../activity';
import { formatDay, formatMetric } from '../usageFormat';
import { niceCeil, providerLabel } from '../utils';
import styles from './Usage.module.scss';

const DAYS = 14;
const OTHER = 'other';
/** Bottom to top. Everything without its own color folds into "other". */
const SERIES = ['claude', 'codex', OTHER] as const;

const amountOf = (day: UsageDay, series: string): number =>
  series === OTHER
    ? [...day.byProvider].reduce(
        (sum, [id, value]) => (id === 'claude' || id === 'codex' ? sum : sum + value),
        0
      )
    : (day.byProvider.get(series) ?? 0);

export function DailyUsage({ data, metric }: { data: UsageOverview; metric: UsageMetric }) {
  const { t, i18n } = useTranslation();
  const [active, setActive] = useState<number | null>(null);
  const language = i18n.language;
  const days = dailyUsage(data, metric, DAYS);
  const series = SERIES.filter((id) => days.some((day) => amountOf(day, id) > 0));
  const top = niceCeil(Math.max(0, ...days.map((day) => day.total)));
  const name = (id: string) => (id === OTHER ? t('dashboard.usage_rest') : providerLabel(id, id));
  const format = (value: number) => formatMetric(value, metric, language);
  const activeDay = active === null ? undefined : days[active];

  if (series.length === 0) return <p className={styles.empty}>{t('dashboard.usage_empty')}</p>;
  // Seven labels at most; the last one, today, always keeps its label.
  const step = Math.ceil(days.length / 7);

  return (
    <>
      <ul className={styles.keys}>
        {series.map((id) => (
          <li key={id}>
            <i data-series={id} aria-hidden="true" />
            {name(id)}
          </li>
        ))}
      </ul>
      <div className={styles.plot} aria-hidden="true" onMouseLeave={() => setActive(null)}>
        {[1, 0.5].map((ratio) => (
          <span key={ratio} className={styles.grid} style={{ bottom: `${ratio * 100}%` }}>
            <span>{format(top * ratio)}</span>
          </span>
        ))}
        {days.map((day, index) => (
          <div
            key={day.date}
            className={styles.column}
            data-active={active === index || undefined}
            onMouseEnter={() => setActive(index)}
            onClick={() => setActive(active === index ? null : index)}
          >
            {series.map((id) => {
              const amount = amountOf(day, id);
              return amount > 0 ? (
                <span key={id} data-series={id} style={{ height: `${(amount / top) * 100}%` }} />
              ) : null;
            })}
          </div>
        ))}
        {activeDay && active !== null && (
          <div
            className={styles.tooltip}
            style={{
              left: `${((active + 0.5) / days.length) * 100}%`,
              transform: `translateX(-${((active + 0.5) / days.length) * 100}%)`,
            }}
          >
            <b>{formatDay(activeDay.date, language)}</b>
            {series.map((id) => (
              <span key={id}>
                <i data-series={id} />
                {name(id)} <b>{format(amountOf(activeDay, id))}</b>
              </span>
            ))}
            {series.length > 1 && (
              <span>
                {t('dashboard.usage_total')} <b>{format(activeDay.total)}</b>
              </span>
            )}
          </div>
        )}
      </div>
      <div className={styles.axis} aria-hidden="true">
        {days.map((day, index) => (
          <span key={day.date}>
            {(days.length - 1 - index) % step === 0 ? formatDay(day.date, language) : ''}
          </span>
        ))}
      </div>
      <Collapsible label={t('dashboard.traffic_table')}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">{t('dashboard.usage_day')}</th>
              {series.map((id) => (
                <th key={id} scope="col">
                  {name(id)}
                </th>
              ))}
              <th scope="col">{t('dashboard.usage_total')}</th>
            </tr>
          </thead>
          <tbody>
            {days.map((day) => (
              <tr key={day.date}>
                <th scope="row">{formatDay(day.date, language)}</th>
                {series.map((id) => (
                  <td key={id}>{format(amountOf(day, id))}</td>
                ))}
                <td>{format(day.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Collapsible>
    </>
  );
}
