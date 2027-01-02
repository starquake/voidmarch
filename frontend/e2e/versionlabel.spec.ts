import type { Page } from '@playwright/test';

import type { CanvasBox } from '../src/debug.ts';
import { expect, test } from './fixtures.ts';
import { state } from './hunt.ts';

/** What the E2E server's /version answers, as far as the spec reads it. */
interface VersionInfo {
  commit: string;
}

/** A preview's answer, as deploy.sh's environment makes the server give it. */
const PREVIEW = { env: 'production', version: '1.2.0', commit: 'f6d3684', date: '2026-12-29T12:00:00Z', deployEnv: 'preview', prNumber: 578 };

/** The right edge of a box. */
const right = (box: CanvasBox): number => box.x + box.width;

async function online(page: Page, path = '/'): Promise<void> {
  await page.goto(path);
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
}

test('the bottom right names the server build left of the key hint, also when F3 adds lines (#442)', async ({ page, request }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const info = (await (await request.get('/version')).json()) as VersionInfo;
  await online(page);

  const before = await state(page);
  // The E2E server wasn't deployed, so it shows the commit (decision 4).
  expect(before.versionLabel?.text).toBe(info.commit);
  const label = before.versionLabel?.box;
  if (label === undefined) {
    throw new Error('no label');
  }
  // With F3 off the HUD's text is the key hint alone: the build is on its line, left of it.
  expect(right(label)).toBeLessThan(before.hudText.x);
  expect(label.y).toBeCloseTo(before.hudText.y, 0);
  expect(label.height).toBeCloseTo(before.hudText.height, 0);

  // F3's lines go under the hint, which moves up; the build moves with it.
  await page.keyboard.press('F3');
  await expect.poll(async () => (await state(page)).hudText.height).toBeGreaterThan(before.hudText.height);
  const after = await state(page);
  const moved = after.versionLabel?.box;
  expect(moved?.y).toBeCloseTo(after.hudText.y, 0);
  expect(moved?.y).toBeLessThan(label.y);
  expect(moved === undefined ? undefined : right(moved)).toBeCloseTo(right(label), 0);
});

test('on a narrow window the build goes above the key hint, clear of the part slots (#675)', async ({ page }) => {
  await online(page);
  // The part slots and bars show, and are measured, a moment after the game is online.
  await expect
    .poll(
      async () => {
        const { versionLabel, hudText } = await state(page);

        return versionLabel === undefined ? undefined : hudText.y - (versionLabel.box.y + versionLabel.box.height);
      },
      { message: 'above the hint' },
    )
    .toBeGreaterThanOrEqual(-1);
  const s = await state(page);
  const box = s.versionLabel?.box;
  if (box === undefined) {
    throw new Error('no label');
  }
  expect(right(box), 'in line with its right edge').toBeCloseTo(right(s.hudText), 0);
  const gauge = await page.locator('#hud-gauge').boundingBox();
  expect(s.hudText.x, 'the hint clears the slots and bars').toBeGreaterThan((gauge?.x ?? 0) + (gauge?.width ?? 0));
});

test.describe('on a Mac', () => {
  // Playwright's browsers say they run on Windows; a Mac's fullscreen key has the longer name.
  test.use({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15', viewport: { width: 1280, height: 720 } });

  test('the key hint leaves out the fullscreen key where a narrow window has no room for it (#675)', async ({ page }) => {
    await online(page);
    const full = (await state(page)).hudText.width;
    // How far the hint stays clear of the part slots and bars, in CSS pixels.
    const clear = async (): Promise<number> => {
      const gauge = await page.locator('#hud-gauge').boundingBox();

      return (await state(page)).hudText.x - (gauge === null ? Infinity : gauge.x + gauge.width);
    };
    expect(await clear(), 'room for all of it').toBeGreaterThan(0);

    await page.setViewportSize({ width: 640, height: 360 });
    await expect.poll(async () => (await state(page)).hudText.width, { message: 'shorter' }).toBeLessThan(full * 0.75);
    expect(await clear(), 'clear of the slots and bars').toBeGreaterThan(0);

    await page.setViewportSize({ width: 1280, height: 720 });
    await expect.poll(async () => (await state(page)).hudText.width, { message: 'all of it again' }).toBeCloseTo(full, 0);
  });
});

test('a preview names its pull request and the commit (#442)', async ({ page }) => {
  await page.route('**/version', (route) => route.fulfill({ json: PREVIEW }));
  await online(page);
  expect((await state(page)).versionLabel?.text).toBe('pr-578 f6d3684');
});

test('on touch, with no key hint, the build sits in the corner (#442, decision 5)', async ({ page }) => {
  await page.route('**/version', (route) => route.fulfill({ json: PREVIEW }));
  await online(page, '/?touch=1');
  const s = await state(page);
  const box = s.versionLabel?.box;
  expect(box === undefined ? undefined : right(box)).toBeCloseTo(right(s.hudText), 0);
  expect(box === undefined ? undefined : box.y + box.height).toBeCloseTo(s.hudText.y + s.hudText.height, 0);
});

test('when /version fails the game plays without the label (#442, decision 6)', async ({ page }) => {
  await page.route('**/version', (route) => route.fulfill({ status: 503, body: 'down' }));
  await online(page);
  expect((await state(page)).versionLabel).toBeUndefined();
});

test('on a phone the build keeps clear of the rounded corner, in the safe area (#442)', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium can set a safe area, through its DevTools protocol');
  // An iPhone 17 held sideways, as safearea.spec.ts has it (#516).
  const insets = { top: 0, right: 62, bottom: 20, left: 62 };
  await page.setViewportSize({ width: 874, height: 402 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets });
  await page.route('**/version', (route) => route.fulfill({ json: PREVIEW }));
  await online(page, '/?touch=1');

  const s = await state(page);
  const toCanvas = await page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('#game canvas');

    return canvas === null ? 0 : canvas.width / window.innerWidth;
  });
  expect(toCanvas).toBeGreaterThan(0);
  const box = s.versionLabel?.box;
  expect(box === undefined ? undefined : right(box)).toBeCloseTo(right(s.hudText) - insets.right * toCanvas, 0);
  expect(box === undefined ? undefined : box.y + box.height).toBeCloseTo(s.hudText.y + s.hudText.height - insets.bottom * toCanvas, 0);
});
