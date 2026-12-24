import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { IconZap } from '@/components/ui/icons';
import { QUOTA_ADAPTERS } from '@/features/quota/providers';
import { ClaudeResetGrantDialog } from '@/features/quota/providers/claude/ClaudeResetGrantDialog';
import { useClaudeResetGrants } from '@/features/quota/providers/claude/ClaudeResetGrants';
import { useQuotaActions } from '@/features/quota/hooks/useQuotaActions';
import { useQuotaBatchLoader } from '@/features/quota/hooks/useQuotaBatchLoader';
import { useQuotaStore } from '@/stores';
import type { AuthFileItem } from '@/types';
import { getQuotaCacheKey } from '@/utils/quota/identity';
import styles from './Usage.module.scss';

type Props = {
  file: AuthFileItem;
  /** Row label, so the dialog names the account the way the dashboard does. */
  name: string;
  /** Background count from the scheduler plugin; Codex only. */
  scheduledCount?: number | null;
  /** A window is used up or will run out early: this is when a reset pays off. */
  urgent: boolean;
  disabled: boolean;
  onSettled: () => void;
};

type ButtonProps = {
  label: string;
  count: number | null;
  urgent: boolean;
  busy: boolean;
  disabled: boolean;
  dialog?: boolean;
  onClick: () => void;
};

function ResetButton({ label, count, urgent, busy, disabled, dialog, onClick }: ButtonProps) {
  const { t } = useTranslation();
  return (
    <span className={styles.reset}>
      {count !== null && (
        <span className={styles.note}>
          {count > 0 ? t('dashboard.resets_left', { value: count }) : t('dashboard.resets_none')}
        </span>
      )}
      <button
        type="button"
        className={`${styles.resetButton} ${urgent && count !== 0 ? styles.resetUrgent : ''}`}
        disabled={disabled || busy}
        aria-busy={busy}
        aria-haspopup={dialog ? 'dialog' : undefined}
        title={t('auth_files.quota_reset_hint')}
        onClick={onClick}
      >
        <IconZap size={13} />
        {label}
      </button>
    </span>
  );
}

export function CodexResetAction({ file, scheduledCount, urgent, disabled, onSettled }: Props) {
  const { t } = useTranslation();
  const adapter = QUOTA_ADAPTERS.codex;
  const cacheKey = getQuotaCacheKey(file);
  const snapshot = useQuotaStore((state) => state.codexQuota[cacheKey]);
  const { batchLoading, loadQuota } = useQuotaBatchLoader();
  const { resetQuota, resettingQuotaName } = useQuotaActions(disabled);
  const resetting = resettingQuotaName === cacheKey;

  const wasResetting = useRef(false);
  useEffect(() => {
    if (wasResetting.current && !resetting) onSettled();
    wasResetting.current = resetting;
  }, [resetting, onSettled]);

  const count =
    snapshot?.status === 'success'
      ? (snapshot.rateLimitResetCreditsAvailableCount ?? null)
      : (scheduledCount ?? null);

  const start = async () => {
    // The background count carries no credit ids, and only a fresh list is safe to spend from.
    const current = useQuotaStore.getState().codexQuota[cacheKey];
    if (!current || !adapter.canResetQuota?.(current)) await loadQuota([{ file, type: 'codex' }]);
    resetQuota(file, adapter);
  };

  return (
    <ResetButton
      label={t('codex_quota.reset_button')}
      count={count}
      urgent={urgent}
      busy={batchLoading || resetting}
      disabled={disabled || count === 0}
      onClick={() => void start()}
    />
  );
}

export function ClaudeResetAction({ file, name, urgent, disabled, onSettled }: Props) {
  const { t } = useTranslation();
  const snapshot = useQuotaStore((state) => state.claudeQuota[getQuotaCacheKey(file)]);
  // Reading the grants calls Anthropic, so wait until the operator asks or has loaded quota.
  const [asked, setAsked] = useState(false);
  const [opening, setOpening] = useState(false);
  const enabled = asked || snapshot?.status === 'success';
  const reset = useClaudeResetGrants(file, enabled, disabled, snapshot, onSettled);
  const { blocked, openDialog } = reset;

  useEffect(() => {
    if (!opening || blocked) return;
    openDialog();
    setOpening(false);
  }, [opening, blocked, openDialog]);

  return (
    <>
      <ResetButton
        label={t(`claude_reset.${reset.buttonLabel}`)}
        count={reset.count}
        urgent={urgent}
        busy={reset.busy}
        disabled={
          disabled || (enabled && reset.blocked) || (reset.count === 0 && !reset.pendingGrantId)
        }
        dialog
        onClick={() => {
          setAsked(true);
          setOpening(true);
        }}
      />
      <ClaudeResetGrantDialog
        open={reset.open}
        grants={reset.grants}
        selected={reset.selected}
        canRedeemGrant={reset.canRedeemGrant}
        onSelect={reset.selectGrant}
        busy={reset.busy}
        loading={reset.loading}
        pendingGrantId={reset.pendingGrantId}
        message={reset.message}
        name={name}
        onConfirm={() => void reset.confirm()}
        onClose={reset.closeDialog}
      />
    </>
  );
}
