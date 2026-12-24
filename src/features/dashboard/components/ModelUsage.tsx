import { useTranslation } from 'react-i18next';
import type { UsageOverview } from '@/services/api/usageOverview';
import { formatCompactNumber } from '@/utils/format';
import { formatShare, formatUsd } from '../usageFormat';
import styles from './Usage.module.scss';

const ROWS = 8;

export function ModelUsage({ data }: { data: UsageOverview }) {
  const { t, i18n } = useTranslation();
  const total = data.last7Days.usd;
  if (data.models.length === 0) {
    return <p className={styles.empty}>{t('dashboard.usage_empty')}</p>;
  }
  return (
    <div className={styles.scroll}>
      <table className={styles.table} aria-labelledby="usage-models">
        <thead>
          <tr>
            <th scope="col">{t('dashboard.usage_model')}</th>
            <th scope="col">{t('dashboard.metric_usd')}</th>
            <th scope="col">{t('dashboard.usage_share')}</th>
            <th scope="col">{t('dashboard.metric_tokens')}</th>
            <th scope="col">{t('dashboard.metric_requests')}</th>
          </tr>
        </thead>
        <tbody>
          {data.models.slice(0, ROWS).map((model) => {
            const share = total > 0 ? (model.usd / total) * 100 : 0;
            return (
              <tr key={`${model.provider}:${model.model}`}>
                <th scope="row">{model.model}</th>
                <td>
                  {model.priceCoverage > 0 || model.tokens === 0
                    ? formatUsd(model.usd, i18n.language)
                    : t('dashboard.usage_no_price')}
                </td>
                <td>
                  <span className={styles.share}>
                    <i
                      data-series={
                        model.provider === 'claude' || model.provider === 'codex'
                          ? model.provider
                          : 'other'
                      }
                      style={{ width: `${share}%` }}
                      aria-hidden="true"
                    />
                  </span>
                  <span className={styles.percent}>{formatShare(share, i18n.language)}</span>
                </td>
                <td>{formatCompactNumber(model.tokens)}</td>
                <td>{model.requests.toLocaleString(i18n.language)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
