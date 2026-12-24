import { useTranslation } from 'react-i18next';
import { useNow } from '@/hooks/useNow';
import type { Pace, PaceState } from '../pace';
import { formatDatedMoment, formatMoment, formatShare, formatSpan } from '../usageFormat';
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

type Props = {
  label: string;
  /** What has been used of the window, in its own unit. */
  spent: string;
  pace: Pace;
  timeZone: string;
  /** Name the day by date: a weekday is ambiguous in windows longer than a week. */
  dated?: boolean;
};

/** One quota window: used share against an even pace, verdict and reset. */
export function QuotaWindow({ label, spent, pace, timeZone, dated = false }: Props) {
  const { t, i18n } = useTranslation();
  const now = useNow();
  const language = i18n.language;
  const { state, used, elapsed, projected, recentProjected, runsOutAtMs, resetAtMs } = pace;
  const share = (value: number) => formatShare(value, language);
  const moment = (atMs: number) =>
    (dated ? formatDatedMoment : formatMoment)(atMs, language, timeZone);

  let detail: string | null = null;
  if (state === 'fast' && runsOutAtMs !== null && resetAtMs !== null) {
    detail = t('dashboard.pace_fast_detail', {
      time: moment(runsOutAtMs),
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
        {state !== 'unknown' && <span className={styles.note}>{spent}</span>}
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
            <span className={styles.note}>{moment(resetAtMs)}</span>
          </>
        )}
      </div>
    </li>
  );
}
