import type { Page } from '@playwright/test';

import { TRACKS, decodes, releaseDecodes, watchDecodes } from './decodes.ts';
import { expect, fresh, test } from './fixtures.ts';

// Each test boots the game, which waits for the GPU to build the shaders (#471): up to 25 s by itself on a busy machine (#627).
test.describe.configure({ timeout: 60_000 });

/** Where the files are served. */
const STATIC = String.raw`\/static\/`;

/** A file's URL ends with its content hash (#470). */
const HASH = String.raw`\?v=[0-9a-f]{16}$`;

/** The enemies' sheets, held back so the strip stays up mid-load. */
const ENEMY_SHEETS = new RegExp(String.raw`${STATIC}assets\/(klaed|nairan|nautolan)\/`);

/** Phaser, the largest part of the game's code, held back to keep the entry module's screens up (#227, decision 8). */
const PHASER = new RegExp(String.raw`${STATIC}js\/vendor\/phaser\.js${HASH}`);

/** The rules. */
const RULES = new RegExp(String.raw`${STATIC}wasm\/sim\.wasm${HASH}`);

/** Files the bar counts that the server gzips (#230): the game's code, the rules, and a layout Phaser's loader fetches. */
const GZIPPED = [PHASER, RULES, new RegExp(String.raw`${STATIC}assets\/environment\/background-stars\.json${HASH}`)];

/** Holds the requests matching url until the returned function lets them through. */
async function hold(page: Page, url: RegExp): Promise<() => void> {
  let release = (): void => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(url, async (route) => {
    await gate;
    await route.continue();
  });

  return release;
}

/** Whether phaser.js has finished downloading. */
const phaserLoaded = (page: Page): Promise<boolean> =>
  page.evaluate(() => performance.getEntriesByType('resource').some((entry) => new URL(entry.name).pathname.endsWith('/js/vendor/phaser.js')));

/** Each category on the strip, with its state. */
const categories = (page: Page): Promise<string[]> =>
  page.locator('#loading-categories li').evaluateAll((items) => items.map((li) => `${li.textContent}:${li.getAttribute('class') ?? ''}`));

/** The bar's value, as a screen reader reads it. */
const barValue = async (page: Page): Promise<number> => Number(await page.locator('#loading-bar').getAttribute('aria-valuenow'));

/** The bar's value and the number the strip shows, read at the same moment. */
const barAndPercent = (page: Page): Promise<{ value: number; percent: string | null }> =>
  page.evaluate(() => ({
    value: Number(document.querySelector('#loading-bar')?.getAttribute('aria-valuenow')),
    percent: document.querySelector('#loading-percent')?.textContent ?? null,
  }));

/** A value the bar took, or null for none, with the strip's label at the time. */
interface BarStep {
  label: string;
  value: number | null;
}

/** The light along the bar (#521): whether it runs, where it is now, and whether it shows at all. */
const light = (page: Page): Promise<{ running: boolean; transform: string; display: string }> =>
  page.locator('#loading-bar').evaluate((bar) => {
    const style = getComputedStyle(bar, '::after');

    return {
      running: bar.getAnimations({ subtree: true }).some((animation) => animation.playState === 'running'),
      transform: style.transform,
      display: style.display,
    };
  });

/** The bar counted up and never back, then said Getting ready, full and with no number, once, at the end (#521). */
function expectOneFill(steps: BarStep[]): void {
  const values = steps.flatMap((s) => (s.value === null ? [] : [s.value]));
  expect(values, 'the bar never goes back').toEqual(values.toSorted((a, b) => a - b));
  expect(Math.max(...values), 'the number stops below 100').toBeLessThan(100);
  expect(steps.at(-1), 'it ends Getting ready, with no number').toEqual({ label: 'Getting ready', value: null });
  expect(steps.filter((s) => s.label === 'Getting ready'), 'and gets there once').toHaveLength(1);
}

/** Records every value the bar takes once the strip first shows, on window.barSteps. */
async function recordBar(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const steps: BarStep[] = [];
    (window as unknown as { barSteps: BarStep[] }).barSteps = steps;
    new MutationObserver(() => {
      const bar = document.querySelector('#loading-bar');
      if (bar === null || (steps.length === 0 && document.querySelector<HTMLElement>('#loading-strip')?.hidden !== false)) {
        return;
      }
      const value = bar.getAttribute('aria-valuenow');
      const step = { label: document.querySelector('#loading-what')?.textContent ?? '', value: value === null ? null : Number(value) };
      const last = steps.at(-1);
      if (last?.label !== step.label || last.value !== step.value) {
        steps.push(step);
      }
    }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  });
}

const online = async (page: Page): Promise<void> => {
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
};

fresh("the name screen shows before the game's code is in, and the strip reads Loading game until it is", async ({ page }) => {
  const release = await hold(page, PHASER);
  const phaser = page.waitForRequest(PHASER);
  await page.goto('/', { waitUntil: 'commit' });
  await phaser;
  const name = page.locator('#name-form');
  await expect(name).toBeVisible();
  expect(await phaserLoaded(page), 'phaser.js is still downloading').toBe(false);

  // Typing a name overlaps the download.
  await page.getByLabel('Pick a name').fill('Early');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(name).toBeHidden();

  const strip = page.locator('#loading-strip');
  const play = page.locator('#intro-play');
  await expect(strip).toBeVisible();
  await expect(page.locator('#intro-form')).toBeVisible();
  await expect(page.locator('#loading-what')).toHaveText('Loading game');
  await expect.poll(() => barValue(page), "the code's download counts what is in").toBeGreaterThan(0);
  await expect.poll(() => categories(page)).toEqual(['Ships:waiting', 'Enemies:waiting', 'Space:waiting', 'Sounds:waiting', 'Music:waiting']);
  await expect(page.locator('#loading-categories'), 'in sentence case, like the intro above it (#606, decision 29)').toHaveCSS('text-transform', 'none');
  await expect(play).toBeDisabled();
  expect(await phaserLoaded(page), 'phaser.js is still downloading').toBe(false);

  release();
  // The game's boot ends the strip, and waits for the GPU to build the shaders (#471): slow on a busy machine, so only the test's time bounds it.
  await expect(strip).toBeHidden({ timeout: 0 });
  await expect(play).toBeEnabled();
  await online(page);
});

fresh('a first visit loads behind the name screen, then shows the intro with the strip until the game is up', async ({ page }) => {
  const release = await hold(page, ENEMY_SHEETS);
  const sockets: string[] = [];
  page.on('websocket', (ws) => sockets.push(ws.url()));
  const registered: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/players')) {
      registered.push(request.url());
    }
  });

  const shipSheet = page.waitForRequest(new RegExp(String.raw`${STATIC}assets\/mainship\/`));
  await page.goto('/');
  const name = page.locator('#name-form');
  await expect(name).toBeVisible();
  await shipSheet;
  await expect(page.locator('#loading-strip'), 'the name screen shows no progress').toBeHidden();
  expect(sockets, 'nothing connects before the name').toEqual([]);
  expect(registered, 'nothing registers before the name').toEqual([]);

  await page.getByLabel('Pick a name').fill('Loader');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect(name).toBeHidden();

  const strip = page.locator('#loading-strip');
  const intro = page.locator('#intro-form');
  const play = page.locator('#intro-play');
  await expect(strip).toBeVisible();
  await expect(intro).toBeVisible();
  await expect(page.locator('#loading-what')).toHaveText('Loading enemies');
  await expect.poll(() => categories(page)).toEqual(['Ships:done', 'Enemies:loading', 'Space:waiting', 'Sounds:waiting', 'Music:waiting']);
  const percent = Number((await page.locator('#loading-percent').textContent())?.replace('%', ''));
  expect(percent).toBeGreaterThan(0);
  expect(percent).toBeLessThan(100);
  expect((await light(page)).running, 'the light moves during the download too (#521)').toBe(true);
  await expect(play, 'Play waits for the game').toBeDisabled();
  await expect(page.locator('#intro-more')).toHaveText('F1 shows all the keys.');
  const introBox = await intro.boundingBox();
  const stripBox = await strip.boundingBox();
  expect((introBox?.y ?? 0) + (introBox?.height ?? 0), 'the intro sits above the strip').toBeLessThanOrEqual(stripBox?.y ?? 0);

  await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');
  await expect(intro, 'neither Esc nor Enter closes it while loading').toBeVisible();

  await page.evaluate(() => {
    window.addEventListener('keydown', (event) => {
      if (event.code === 'F1') {
        document.body.dataset.f1Prevented = String(event.defaultPrevented);
      }
    });
  });
  await page.keyboard.press('F1');
  await expect(page.locator('body'), "F1 keeps the browser's own help closed").toHaveAttribute('data-f1-prevented', 'true');
  await expect(intro, 'F1 leaves it open while loading').toBeVisible();
  await expect(page.locator('#intro-controls'), 'and shows all the keys (#606)').toContainText('Fly and fight');
  await expect(page.locator('#intro-hint')).toHaveText('F1 opens and closes this');

  release();
  // The game's boot ends the strip, and waits for the GPU to build the shaders (#471): slow on a busy machine, so only the test's time bounds it.
  await expect(strip).toBeHidden({ timeout: 0 });
  await expect(play).toBeEnabled();
  await expect(page.locator('#intro-hint')).toContainText('Esc closes');
  await online(page);
  await expect(intro, 'the intro stays until Play').toBeVisible();

  await play.click();
  await expect(intro).toBeHidden();
});

test("a returning player sees the strip alone, reading Loading game until the game's code is in, then the game", async ({ page }) => {
  const releaseCode = await hold(page, PHASER);
  const release = await hold(page, ENEMY_SHEETS);
  const phaser = page.waitForRequest(PHASER);
  await page.goto('/', { waitUntil: 'commit' });
  await phaser;
  const strip = page.locator('#loading-strip');
  await expect(strip).toBeVisible();
  await expect(page.locator('#loading-what')).toHaveText('Loading game');
  expect(await phaserLoaded(page), 'phaser.js is still downloading').toBe(false);
  await expect(page.locator('#name-form')).toBeHidden();
  await expect(page.locator('#intro-form')).toBeHidden();

  releaseCode();
  await expect(page.locator('#loading-what')).toHaveText('Loading enemies');
  expect(await page.evaluate(() => window.voidmarch?.ready ?? false), 'the game waits for its files').toBe(false);

  release();
  // The game's boot ends the strip, and waits for the GPU to build the shaders (#471): slow on a busy machine, so only the test's time bounds it.
  await expect(strip).toBeHidden({ timeout: 0 });
  await online(page);
});

test("one bar by bytes: it counts the game's gzipped code as it streams, never goes back, and ends on Getting ready once", async ({ page }) => {
  await recordBar(page);
  const gzipped = Promise.all(GZIPPED.map((url) => page.waitForResponse(url)));
  const release = await hold(page, PHASER);
  const phaser = page.waitForRequest(PHASER);
  await page.goto('/', { waitUntil: 'commit' });
  await phaser;
  await expect(page.locator('#loading-what')).toHaveText('Loading game');
  // main.js and the protobuf modules stream in while Phaser is held.
  await expect.poll(() => barValue(page)).toBeGreaterThan(0);
  // They may still be streaming, so the bar and its number are read at one moment.
  const { value: held, percent } = await barAndPercent(page);
  expect(held, 'Phaser is most of what is left').toBeLessThan(50);
  expect(percent, 'the number shows the bar').toBe(`${String(held)}%`);
  await expect(page.locator('#loading-what')).toHaveText('Loading game');
  expect(await phaserLoaded(page), 'phaser.js is still downloading').toBe(false);

  release();
  // The game's boot ends the strip, and waits for the GPU to build the shaders (#471): slow on a busy machine, so only the test's time bounds it.
  await expect(page.locator('#loading-strip')).toBeHidden({ timeout: 0 });
  await online(page);
  const steps = await page.evaluate(() => (window as unknown as { barSteps: BarStep[] }).barSteps);
  expectOneFill(steps);
  expect(steps.some((s) => s.label === 'Loading game' && (s.value ?? 0) > 0), 'the code counts before it runs').toBe(true);
  expect(steps.some((s) => !['Loading game', 'Getting ready'].includes(s.label) && s.value !== null), 'then the files count').toBe(true);
  for (const response of await gzipped) {
    const headers = await response.allHeaders();
    expect(headers['content-encoding'], `${response.url()} arrives gzipped`).toBe('gzip');
    expect(Number(headers['content-length']), `${response.url()} gives its length, for the loader's progress`).toBeGreaterThan(0);
  }
});

test('the rules download once, starting when the code is in (decision 10)', async ({ page }) => {
  const rules: string[] = [];
  page.on('request', (request) => {
    if (RULES.test(request.url())) {
      rules.push(request.url());
    }
  });
  // The second request for main.js is import()'s, after the entry module's download: holding it keeps the game's code from running.
  let mainRequests = 0;
  let releaseImport = (): void => undefined;
  const imported = new Promise<void>((resolve) => {
    releaseImport = resolve;
  });
  await page.route(new RegExp(String.raw`${STATIC}js\/main\.js${HASH}`), async (route) => {
    mainRequests += 1;
    if (mainRequests > 1) {
      await imported;
    }
    await route.continue();
  });
  const rulesRequested = page.waitForRequest(RULES);
  await page.goto('/', { waitUntil: 'commit' });
  await rulesRequested;
  await expect.poll(() => mainRequests, 'and the game code is held').toBe(2);

  releaseImport();
  // The game's boot ends the strip, and waits for the GPU to build the shaders (#471): slow on a busy machine, so only the test's time bounds it.
  await expect(page.locator('#loading-strip')).toBeHidden({ timeout: 0 });
  await online(page);
  expect(rules, 'the game runs the bytes the entry module downloaded').toHaveLength(1);
});

/** The UI font, which index.html preloads (#239). */
const UI_FONT = new RegExp(String.raw`${STATIC}fonts\/exo2\.woff2${HASH}`);

test('the UI font downloads once, from its preload in index.html (#239)', async ({ page }) => {
  const fonts: string[] = [];
  page.on('request', (request) => {
    if (UI_FONT.test(request.url())) {
      fonts.push(request.url());
    }
  });
  await page.goto('/');
  await online(page);
  const timing = await page.evaluate((source) => {
    const entries = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
    const css = entries.find((entry) => new URL(entry.name).pathname.endsWith('/css/style.css'));

    return {
      fontStarts: entries.filter((entry) => new RegExp(source).test(entry.name)).map((entry) => entry.startTime),
      cssEnd: css?.responseEnd ?? 0,
    };
  }, UI_FONT.source);
  // Firefox names no initiator for a preload, so its timing tells: only the preload asks before the stylesheet is in.
  expect(timing.fontStarts, 'one download').toHaveLength(1);
  expect(timing.fontStarts[0] ?? Infinity, 'started by the preload link, before the stylesheet is in').toBeLessThan(timing.cssEnd);
  expect(fonts, 'the stylesheet reuses it').toHaveLength(1);
});

/** What a page fetched under the static paths: each URL, and the bytes that crossed the network for it (0 from the cache). */
const staticFetches = (page: Page): Promise<{ url: string; transferSize: number }[]> =>
  page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .filter((entry) => new URL(entry.name).pathname.startsWith('/static/'))
      .map((entry) => ({ url: entry.name, transferSize: (entry as PerformanceResourceTiming).transferSize })),
  );

test('a return visit takes every file the first one loaded from the cache, asking the server about none, and the bar still fills once (#238)', async ({
  page,
}) => {
  // Two boots, each waiting for the GPU to build the shaders (#471): up to 25 s each on a busy machine (#627).
  test.setTimeout(90_000);
  await page.goto('/');
  await online(page);
  const first = await staticFetches(page);
  expect(first.length, 'the first visit loads the game').toBeGreaterThan(100);
  expect(
    first.filter(({ url }) => !new RegExp(HASH).test(url)),
    'every file is asked for by its hashed URL',
  ).toEqual([]);
  expect(first.some(({ url }) => UI_FONT.test(url)), "style.css's fonts too").toBe(true);

  await recordBar(page);
  await page.goto('about:blank');
  await page.goto('/');
  await online(page);
  const loaded = new Set(first.map(({ url }) => url));
  const again = (await staticFetches(page)).filter(({ url }) => loaded.has(url));
  const urls = again.map(({ url }) => url);
  // A font may not show at all: Firefox keeps the fonts it has, and asks no cache for them.
  for (const file of [PHASER, RULES, /\/js\/main\.js\?/, /\/assets\/mainship\//]) {
    expect(urls.some((url) => file.test(url)), `the return visit loads ${file.source}`).toBe(true);
  }
  expect(
    again.filter(({ transferSize }) => transferSize > 0).map(({ url }) => url),
    'none asks the server again',
  ).toEqual([]);

  expectOneFill(await page.evaluate(() => (window as unknown as { barSteps: BarStep[] }).barSteps));
});

test('once every byte is in, the strip says Getting ready with a full bar and no number, and the light keeps moving until the game is up (#521)', async ({
  page,
}) => {
  await watchDecodes(page, true);
  await page.goto('/');
  await expect.poll(() => decodes(page), { message: 'the last files are in, and decoding' }).toEqual({ started: TRACKS.length, done: 0 });

  const strip = page.locator('#loading-strip');
  await expect(page.locator('#loading-what')).toHaveText('Getting ready');
  await expect(strip).toBeVisible();
  await expect(page.locator('#loading-count'), 'no number, and no dot before it').toBeHidden();
  expect(await page.locator('#loading-bar').getAttribute('aria-valuenow'), 'a screen reader hears no value').toBeNull();
  expect(await page.locator('#loading-fill').evaluate((fill) => fill.style.width), 'the bar is full').toBe('100%');
  expect(await categories(page)).toEqual(['Ships:done', 'Enemies:done', 'Space:done', 'Sounds:done', 'Music:done']);
  const before = await light(page);
  expect(before.running, 'the light runs').toBe(true);
  await expect.poll(async () => (await light(page)).transform, 'and moves').not.toBe(before.transform);
  expect(await page.evaluate(() => window.voidmarch?.ready ?? false), 'the game waits for the music').toBe(false);

  await releaseDecodes(page);
  // The game's boot ends the strip, and waits for the GPU to build the shaders (#471): slow on a busy machine, so only the test's time bounds it.
  await expect(strip).toBeHidden({ timeout: 0 });
  await online(page);
});

test('with reduce motion on, no light moves along the bar, and only the text changes (#521)', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await watchDecodes(page, true);
  await page.goto('/');
  await expect(page.locator('#loading-what')).toHaveText('Getting ready');
  const { running, display } = await light(page);
  expect({ running, display }).toEqual({ running: false, display: 'none' });

  await releaseDecodes(page);
  // The game's boot ends the strip, and waits for the GPU to build the shaders (#471): slow on a busy machine, so only the test's time bounds it.
  await expect(page.locator('#loading-strip')).toBeHidden({ timeout: 0 });
  await online(page);
});
