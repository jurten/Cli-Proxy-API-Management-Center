/**
 * Reset spends a limited grant; Refresh is free. They sit side by side on every
 * quota card, so each reset button must not share Refresh's glyph or styling.
 *
 * Textual for the same reason as quotaClassContract.test.ts: the hosts bind
 * their CSS Modules at import time, which cannot run under `bun test`.
 */

import { describe, expect, test } from 'bun:test';

const read = (path: string) => Bun.file(new URL(`../${path}`, import.meta.url)).text();

/** Each `<button …>…</button>` / `<Button …>…</Button>` block that calls a reset handler. */
const resetButtons = (source: string) =>
  [...source.matchAll(/<(button|Button)\b[\s\S]*?<\/\1>/g)]
    .map((match) => match[0])
    .filter((block) => /resetQuota\(|onClick=\{onReset\}|claudeReset\.openDialog/.test(block));

const HOSTS = [
  {
    tsx: 'src/features/quota/components/QuotaCard.tsx',
    scss: 'src/features/quota/components/QuotaCard.module.scss',
    resetClass: 'actionPillReset',
    expectedResets: 2,
  },
  {
    tsx: 'src/features/authFiles/components/AuthFileQuotaSection.tsx',
    scss: 'src/features/authFiles/components/AuthFileQuota.module.scss',
    resetClass: 'quotaSpendResetButton',
    expectedResets: 1,
  },
];

describe('reset and refresh quota actions stay distinct', () => {
  for (const host of HOSTS) {
    test(`${host.tsx} marks every reset button apart from Refresh`, async () => {
      const blocks = resetButtons(await read(host.tsx));
      expect(blocks).toHaveLength(host.expectedResets);
      for (const block of blocks) {
        expect(block).toContain('IconZap');
        expect(block).not.toContain('IconRefreshCw');
        expect(block).toContain(`styles.${host.resetClass}`);
        expect(block).toContain("t('auth_files.quota_reset_hint')");
      }
    });

    test(`${host.scss} tints ${host.resetClass} with warning tokens`, async () => {
      const css = await read(host.scss);
      const rule = css.slice(css.indexOf(`.${host.resetClass}`));
      expect(rule).toMatch(/^[^}]*var\(--warning-text\)/);
      expect(rule).toMatch(/^[^}]*margin-right:\s*auto/);
    });
  }

  test('the reset tooltip warns that it is not a refresh', async () => {
    const en = JSON.parse(await read('src/i18n/locales/en.json'));
    expect(en.auth_files.quota_reset_hint).toMatch(/not a refresh/i);
  });
});
