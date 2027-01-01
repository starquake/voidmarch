import type { Page } from '@playwright/test';

import { expect } from './fixtures.ts';
import { state } from './hunt.ts';

/** Changes one option on the settings screen (#145): F2 opens it, a click on the row changes it, and Esc closes it. */
export async function changeOption(page: Page, label: string): Promise<void> {
  await page.keyboard.press('F2');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(true);
  await page.locator('#settings-rows .settings-row', { hasText: label }).click();
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(false);
}

/** Picks value for the option with label on the settings screen: clicks on its row go round its values (#601) until it shows value. */
export async function pickOption(page: Page, label: string, value: string): Promise<void> {
  await page.keyboard.press('F2');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(true);
  const row = page.locator('#settings-rows .settings-row', { hasText: label });
  for (let i = 0; i < 3 && (await row.textContent()) !== `${label}${value}`; i++) {
    await row.click();
  }
  await expect(row).toHaveText(`${label}${value}`);
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(false);
}
