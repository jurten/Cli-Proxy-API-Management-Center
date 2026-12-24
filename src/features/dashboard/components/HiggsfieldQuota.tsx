import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useNow } from '@/hooks/useNow';
import type { HiggsfieldAccount } from '@/services/api/higgsfield';
import { creditPace, summarizeCredits } from '../higgsfield';
import page from '../dashboard.module.scss';
import { QuotaWindow } from './QuotaWindow';
import styles from './Usage.module.scss';

type Props = { data: HiggsfieldAccount; failed: boolean; timeZone: string };

/** The plan's credits as an account in the quota list. */
export function HiggsfieldQuota({ data, failed, timeZone }: Props) {
  const { t, i18n } = useTranslation();
  const now = useNow();
  const cycle = useMemo(() => summarizeCredits(data, timeZone).cycle, [data, timeZone]);
  const credits = (value: number) =>
    value.toLocaleString(i18n.language, { maximumFractionDigits: 2 });
  const plan = data.plan && data.plan[0].toUpperCase() + data.plan.slice(1);

  return (
    <li className={styles.account}>
      <header className={styles.accountHead}>
        <h3>Higgsfield</h3>
        <span className={failed ? page.critical : styles.note}>
          {failed
            ? t('dashboard.usage_stale', {
                time: new Date(data.generatedAtMs).toLocaleTimeString(i18n.language, {
                  hour: '2-digit',
                  minute: '2-digit',
                  hourCycle: 'h23',
                  timeZone,
                }),
              })
            : plan && t('dashboard.higgsfield_plan', { plan })}
        </span>
      </header>
      {cycle ? (
        <ul className={styles.windows}>
          <QuotaWindow
            label={t('dashboard.pace_month')}
            spent={t('dashboard.higgsfield_spent_of', {
              amount: credits(Math.max(0, cycle.credits)),
              total: credits(Math.max(0, cycle.credits) + data.credits),
            })}
            pace={creditPace(data, cycle, now)}
            timeZone={timeZone}
            dated
          />
        </ul>
      ) : (
        <p className={styles.note}>{t('dashboard.higgsfield_no_reset')}</p>
      )}
    </li>
  );
}
