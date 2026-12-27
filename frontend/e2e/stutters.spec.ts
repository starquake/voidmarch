import type { Page } from '@playwright/test';

import { NOTICE_MS } from '../src/sim/tuning.ts';
import type { StutterReport } from '../src/stutters.ts';
import { expect, test } from './fixtures.ts';
import { state } from './hunt.ts';

declare global {
  interface Window {
    /** What the game copied to the clipboard, oldest first. */
    copied?: string[];
    /** Set, the next copy waits until the spec calls releaseCopy. */
    holdCopy?: boolean;
    releaseCopy?: () => void;
  }
}

/** How long the spec holds the page up: far longer than any frame, even in CI's software WebGL. */
const BLOCK_MS = 400;

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const copied: string[] = [];
    window.copied = copied;
    // Firefox lets no page read the clipboard under test, so the spec keeps what the game copies.
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: (text: string): Promise<void> => {
          copied.push(text);
          if (window.holdCopy !== true) {
            return Promise.resolve();
          }
          window.holdCopy = false;

          return new Promise<void>((resolve) => {
            window.releaseCopy = resolve;
          });
        },
      },
    });
  });
  await page.goto('/');
  await page.waitForFunction(() => window.voidmarch?.scene === 'sandbox');
  await expect(page.locator('#loading-strip'), 'play starts, and with it the recording').toBeHidden();
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
});

/** Lets the game run steady for a second, so the recorder knows its usual frame, then holds the page up. */
async function stutter(page: Page): Promise<void> {
  await page.waitForTimeout(1000);
  await page.evaluate(
    (ms) =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          const end = performance.now() + ms;
          while (performance.now() < end) {
            // Holds the main thread, as a long frame of the game's own would.
          }
          resolve();
        });
      }),
    BLOCK_MS,
  );
}

/** The reports the game copied, read back as JSON. */
async function copiedReports(page: Page): Promise<StutterReport[]> {
  const texts = await page.evaluate(() => window.copied ?? []);

  return texts.map((text) => JSON.parse(text) as StutterReport);
}

test('F9 copies a report with the long frame and the late snapshot the page just had (#481)', async ({ page }) => {
  await stutter(page);
  await expect
    .poll(async () => (await state(page)).stutters.some((e) => e.kind === 'longFrame' && e.ms >= BLOCK_MS - 50), { message: 'window.voidmarch has it' })
    .toBe(true);

  await page.keyboard.press('F9');
  await expect.poll(async () => (await state(page)).hud.toasts).toContain('Debug report copied');
  const [report] = await copiedReports(page);
  expect(report?.report).toBe('voidmarch stutters');
  expect(report?.context.online).toBe(true);
  expect(report?.context.dpr).toBeGreaterThan(0);
  expect(report?.frames).toBeGreaterThan(0);
  const long = report?.events.find((e) => e.kind === 'longFrame' && e.ms >= BLOCK_MS - 50);
  expect(long, 'the long frame').toBeDefined();
  expect(long?.kind === 'longFrame' ? long.frames.length : 0, 'with the frames up to it').toBe(3);
  const late = report?.events.find((e) => e.kind === 'lateSnapshot' && e.gapMs >= BLOCK_MS - 100);
  expect(late, 'the snapshots waited for the page too').toBeDefined();
  expect(late?.kind === 'lateSnapshot' ? late.longFrameMs : 0, 'and the report says the page held them up').toBeGreaterThanOrEqual(BLOCK_MS - 50);
  expect((await state(page)).debugReport).toBe((await page.evaluate(() => window.copied ?? []))[0]);
});

test('the settings\' Copy debug report button copies it and says so itself, on a phone held sideways too (#481)', async ({ page }) => {
  // It waits out the button's words twice.
  test.slow();
  await page.setViewportSize({ width: 812, height: 375 });
  await page.keyboard.press('F2');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(true);
  const button = page.locator('#settings-report');
  await expect(button).toHaveText('Copy debug report');
  await button.click();
  await expect(button, 'the screen can cover the toasts, so the button says it').toHaveText('Copied');
  expect(await copiedReports(page)).toHaveLength(1);
  expect((await state(page)).hud.toasts).not.toContain('Debug report copied');

  await page.keyboard.press('Enter');
  await expect(page.locator('#settings-rows .settings-row.selected')).toHaveText('Sound90%');
  expect(await copiedReports(page), 'Enter changed the row, and copied nothing').toHaveLength(1);
  await expect(button, 'then its own words again').toHaveText('Copy debug report', { timeout: NOTICE_MS + 5000 });

  await button.click();
  await expect(button).toHaveText('Copied');
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(false);
  await page.keyboard.press('F2');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(true);
  await expect(button, 'closing the screen brings its own words back').toHaveText('Copy debug report', { timeout: 1000 });

  await page.evaluate(() => {
    window.holdCopy = true;
  });
  await button.click();
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(false);
  await page.evaluate(() => {
    window.releaseCopy?.();
  });
  await page.keyboard.press('F2');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(true);
  await expect(button, 'a copy that ended after the screen closed says nothing').toHaveText('Copy debug report', { timeout: 1000 });

  await button.click();
  await expect(button).toHaveText('Copied');
  await page.waitForTimeout(NOTICE_MS / 2);
  const second = Date.now();
  await button.click();
  await expect(button).toHaveText('Copied');
  await expect(button, 'a second click starts the wait again').toHaveText('Copy debug report', { timeout: NOTICE_MS + 5000 });
  expect(Date.now() - second, 'the words came back a full wait after the second click').toBeGreaterThanOrEqual(NOTICE_MS - 500);
});

test('a page without the clipboard says the report was not copied (#481)', async ({ page }) => {
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
  });
  await page.keyboard.press('F9');
  await expect.poll(async () => (await state(page)).hud.toasts).toContain('Could not copy the debug report');

  await page.keyboard.press('F2');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(true);
  await page.locator('#settings-report').click();
  await expect(page.locator('#settings-report')).toHaveText('Could not copy');
});
