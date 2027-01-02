import type { Page } from '@playwright/test';

import { touchButtons } from '../src/sim/touch.ts';
import { expect, fresh, keepMouseFree, quietHints, registerPlayer, test } from './fixtures.ts';
import { state, thrustSeen, ticksPass } from './hunt.ts';

// Each test boots the game, which waits for the GPU to build the shaders (#471): up to 25 s by itself on a busy machine (#627).
test.describe.configure({ timeout: 60_000 });

const online = async (page: Page): Promise<void> => {
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
};

/** The goal, the short screen's whole premise. */
const GOAL = 'Destroy the enemies around your home planet, together with your friends.';

/** Whether the intro screen scrolls: its content is taller than the screen. */
const scrolls = (page: Page): Promise<boolean> =>
  page.locator('#intro-form').evaluate((form) => form.scrollHeight > form.clientHeight || form.getBoundingClientRect().bottom > window.innerHeight);

/** Names the first visit's player, past the name screen, to the short intro. */
async function firstVisit(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByLabel('Pick a name').fill('Newcomer');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
}

fresh('a first visit shows the short intro after the name screen, and Play closes it for good (#606)', async ({ page }) => {
  // Two boots, each waiting for the GPU to build the shaders (#471): up to 25 s each on a busy machine (#627).
  test.setTimeout(90_000);
  await firstVisit(page);
  await online(page);
  const intro = page.locator('#intro-form');
  await expect(intro).toBeVisible();
  await expect(page.locator('#intro-premise')).toHaveText(GOAL);
  await expect(page.locator('#intro-basics')).toHaveText(/WASDMove\s*MouseAim\s*Hold left buttonFire/);
  await expect(page.locator('#intro-more')).toHaveText('F1 shows all the keys.');
  await expect(page.locator('#intro-controls'), 'not all the keys').toBeHidden();
  await expect(page.getByText('How it works'), 'nor how it works').toBeHidden();
  await expect(page.locator('#intro-link'), 'nor the link to share').toBeHidden();
  expect(await scrolls(page), 'it fits a small window too').toBe(false);
  expect((await state(page)).introScreen).toBe(true);
  // The news of the first mission waits for the intro to close, so it is seen (#606, after the test of #611).
  await expect.poll(async () => (await state(page)).mission).toMatch(/^[A-Z]\d$/);
  await ticksPass(page, 20);
  expect((await state(page)).bannersShown.filter((b) => b.startsWith("Your squadron's mission")), 'no news over the intro').toEqual([]);

  await page.locator('#intro-play').click();
  await expect(intro).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('voidmarch.introSeen'))).toBe('1');
  await expect.poll(async () => (await state(page)).missionBanner, { message: 'the news shows once the intro closes' }).toMatch(/^Your squadron's mission: clear sector /);

  await page.reload();
  await online(page);
  await ticksPass(page, 2);
  expect((await state(page)).introScreen).toBe(false);
  await expect(intro).toBeHidden();
});

fresh('F1 turns the short intro into the long one, with all the keys and how it works (#606)', async ({ page }) => {
  await firstVisit(page);
  await online(page);
  await expect(page.locator('#intro-basics')).toBeVisible();
  await page.keyboard.press('F1');
  await expect(page.locator('#intro-controls h2')).toHaveText(['Fly and fight', 'When your ship is down', 'Map and scores', 'Screens and mouse']);
  await expect(page.locator('#intro-how')).toContainText('Red arrow');
  await expect(page.locator('.intro-goal h2'), 'the goal has its header (#606, decision 29)').toHaveText('Goal');
  await expect(page.locator('#intro-link')).toBeVisible();
  await expect(page.locator('#intro-basics')).toBeHidden();
  await expect(page.locator('#intro-premise')).toHaveText(`${GOAL} In each ring, destroy the Dreadnought to open the next ring.`);
  // The title, the headers and Play in capitals, the rest as written (#606, decision 31).
  const inCapitals = await page
    .locator('#intro-form')
    .evaluate((form) => [...form.querySelectorAll('h1, h2, button, kbd, b, span, p')].filter((el) => getComputedStyle(el).textTransform === 'uppercase').map((el) => el.textContent));
  expect(inCapitals).toEqual([
    'Voidmarch',
    'Goal',
    'Fly and fight',
    'When your ship is down',
    'Map and scores',
    'Screens and mouse',
    'How it works',
    'Better with friends',
    'Play',
  ]);
  await page.keyboard.press('F1');
  await expect(page.locator('#intro-form')).toBeHidden();
});

for (const { name, viewport, touch } of [
  { name: 'a computer', viewport: { width: 1280, height: 720 }, touch: false },
  { name: 'a phone held sideways', viewport: { width: 667, height: 375 }, touch: true },
]) {
  fresh.describe(`on ${name}`, () => {
    fresh.use({ viewport, hasTouch: touch });

    fresh('the short intro is a box in the middle that fits without scrolling, while the game loads and after (#675)', async ({ page }) => {
      // The enemies' sheets wait, so the loading strip stays up under the screen.
      let release = (): void => undefined;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      await page.route(/\/static\/assets\/(klaed|nairan|nautolan)\//, async (route) => {
        await held;
        await route.continue();
      });
      await page.goto(touch ? '/?touch=1' : '/');
      await page.getByLabel('Pick a name').fill('Newcomer');
      await page.getByRole('button', { name: 'Play', exact: true }).click();
      const strip = page.locator('#loading-strip');
      // The game's code boots behind the name screen and keeps the page busy (#471): slow on a busy machine, so only the test's time bounds it.
      await expect(page.locator('#intro-basics')).toBeVisible({ timeout: 0 });
      await expect(strip).toBeVisible();
      await expect(page.locator('#intro-more')).toHaveText(touch ? 'Help, top left, explains more.' : 'F1 shows all the keys.');
      expect(await scrolls(page), 'while the game loads').toBe(false);
      const loadingBox = await page.locator('#intro-form').boundingBox();
      const stripBox = await strip.boundingBox();
      expect((loadingBox?.y ?? 0) + (loadingBox?.height ?? 0), 'above the strip').toBeLessThanOrEqual(stripBox?.y ?? 0);
      release();
      // The game's boot ends the strip, and waits for the GPU to build the shaders (#471): slow on a busy machine, so only the test's time bounds it.
      await expect(strip).toBeHidden({ timeout: 0 });
      await online(page);
      await expect(page.locator('#intro-play')).toBeEnabled();
      expect(await scrolls(page), 'once the game is up').toBe(false);
      await expect(page.locator('#intro-play')).toBeInViewport({ ratio: 1 });
      await expect(page.locator('.intro-title'), 'no title: the name screen had it').toBeHidden();
      await expect(page.locator('.intro-goal h2')).toHaveText('Goal');
      const box = await page.locator('#intro-form').boundingBox();
      if (box === null) {
        throw new Error('no intro box');
      }
      expect(Math.abs(box.x + box.width / 2 - viewport.width / 2), 'in the middle, across').toBeLessThan(2);
      expect(Math.abs(box.y + box.height / 2 - viewport.height / 2), 'in the middle, up and down').toBeLessThan(2);
      expect(Math.abs(box.y - (loadingBox?.y ?? 0)), 'where it was while the game loaded').toBeLessThan(2);
      const play = await page.locator('#intro-play').boundingBox();
      const goal = await page.locator('.intro-goal').boundingBox();
      expect(play?.width ?? 0, "Play over the box's full width").toBeCloseTo(goal?.width ?? 0, 0);
      expect(play?.width ?? 0).toBeGreaterThan(box.width - 60);
      await expect(page.locator('#intro-form'), 'not see-through: the ship is right behind it').toHaveCSS('background-color', 'rgb(5, 3, 10)');
      await expect.poll(async () => (await state(page)).missionArrowTip, { message: 'the gold arrow shows' }).toBeDefined();
      const arrow = (await state(page)).missionArrowTip;
      const behind = arrow !== undefined && arrow.x > box.x && arrow.x < box.x + box.width && arrow.y > box.y && arrow.y < box.y + box.height;
      expect(behind, 'not behind the box').toBe(false);
      if (touch) {
        await page.locator('#intro-play').tap();
      } else {
        await page.keyboard.press('Enter');
      }
      await expect(page.locator('#intro-form'), touch ? 'a tap on Play plays' : 'Enter plays').toBeHidden();
    });
  });
}

for (const { name, viewport, touch } of [
  { name: 'a computer', viewport: { width: 1280, height: 720 }, touch: false },
  // A 1366x768 laptop screen, less the browser's bars.
  { name: 'a laptop', viewport: { width: 1366, height: 657 }, touch: false },
  { name: 'a phone held sideways', viewport: { width: 667, height: 375 }, touch: true },
]) {
  test.describe(`on ${name}`, () => {
    test.use({ viewport, hasTouch: touch });

    test('the long screen has a picture for each fact, and Play where it is seen first (#606, decision 29)', async ({ page }) => {
      await page.goto(touch ? '/?touch=1' : '/');
      await online(page);
      // F1 opens it on a touch page too; a tap on Help is the touch spec's.
      await page.keyboard.press('F1');
      const intro = page.locator('#intro-form');
      await expect(intro).toBeVisible();
      await expect(page.locator('#intro-play'), touch ? 'at the top' : 'bottom right').toBeInViewport({ ratio: 1 });
      if (touch) {
        expect(await scrolls(page), 'the rest scrolls below Play').toBe(true);
        const title = await page.locator('.intro-title').boundingBox();
        const play = await page.locator('#intro-play').boundingBox();
        expect(Math.abs((play?.y ?? 0) - (title?.y ?? 0)), 'on the title row').toBeLessThan(20);
      } else {
        expect(await scrolls(page), 'all of it fits').toBe(false);
        const keys = await page.locator('#intro-controls').boundingBox();
        const facts = await page.locator('.intro-facts').boundingBox();
        expect(facts?.x ?? 0, 'how it works beside the keys').toBeGreaterThan((keys?.x ?? 0) + (keys?.width ?? 0));
        const f2 = page.locator('#intro-controls > span').filter({ hasText: /^Settings\./ });
        const f1 = page.locator('#intro-controls > span').filter({ hasText: /^This screen$/ });
        expect((await f2.boundingBox())?.height ?? 0, 'the F2 row on one line').toBeCloseTo((await f1.boundingBox())?.height ?? 0, 0);
      }
      const pictures = page.locator('#intro-how .intro-picture');
      await expect(pictures).toHaveCount(8);
      // Measured in the page, in one go: a check that waits for drawn frames takes 30 s under CI's software WebGL.
      const unseen = await pictures.evaluateAll((els) =>
        els.flatMap((el, i) => {
          const form = el.closest('form');
          if (form === null) {
            return [i];
          }
          // The screen scrolls itself on a phone, and the page never does.
          form.scrollTop += el.getBoundingClientRect().top - form.getBoundingClientRect().top - form.clientHeight / 2;
          const r = el.getBoundingClientRect();
          const f = form.getBoundingClientRect();
          const inside = r.width > 0 && r.height > 0 && r.top >= f.top && r.bottom <= f.bottom && r.bottom <= window.innerHeight && r.right <= window.innerWidth;

          return inside ? [] : [i];
        }),
      );
      expect(unseen, 'each picture shows, scrolled to on a phone').toEqual([]);
      const sprites = await pictures.evaluateAll((els) => els.map((el) => getComputedStyle(el).backgroundImage).filter((image) => image !== 'none'));
      expect(sprites.length, 'parts, shield and two ships from the sprites').toBe(4);
      for (const image of sprites) {
        expect(image).toMatch(/\/static\/assets\/(pickups|mainship)\//);
      }
    });
  });
}

test('on a first visit with a squadron to join, the join screen waits hidden behind the intro', async ({ page, ownBrowser, baseURL }) => {
  // Two boots, each waiting for the GPU to build the shaders (#471): up to 25 s each on a busy machine (#627).
  test.setTimeout(90_000);
  await page.goto('/');
  await online(page);
  await expect.poll(async () => (await state(page)).squadron).not.toBe('');
  const squadron = (await state(page)).squadron;

  // A small viewport, since two pages render WebGL in software at once in CI (#22).
  const context = await (await ownBrowser()).newContext({ baseURL: baseURL ?? '', viewport: { width: 480, height: 270 } });
  await keepMouseFree(context);
  await quietHints(context);
  try {
    const token = await registerPlayer(context.request, `Ny${String(Date.now() % 100000)}`);
    await context.addInitScript((t) => {
      localStorage.setItem('voidmarch.token', t);
    }, token);
    const newcomer = await context.newPage();
    await newcomer.goto('/');
    await online(newcomer);
    await expect.poll(async () => (await state(newcomer)).squadronScreen).toBe(true);
    expect((await state(newcomer)).introScreen).toBe(true);
    await expect(newcomer.locator('#squadron-form'), 'one screen at a time (#227)').toBeHidden();

    // Enter plays, and doesn't join the squadron behind the screen.
    await newcomer.keyboard.press('Enter');
    await expect.poll(async () => (await state(newcomer)).introScreen).toBe(false);
    await expect(newcomer.locator('#squadron-form')).toBeVisible();
    expect((await state(newcomer)).squadron).toBe('');
    // The join screen has the focus back: Enter joins the picked squadron.
    await newcomer.keyboard.press('Enter');
    await expect.poll(async () => (await state(newcomer)).squadron).toBe(squadron);
  } finally {
    // An open page keeps rendering WebGL through later specs (#22).
    await context.close();
  }
});

test('F1 opens and closes the intro, Esc closes it, and the ship holds still under it', async ({ page }) => {
  await page.goto('/');
  await online(page);
  const intro = page.locator('#intro-form');
  await expect(intro, 'signed-in specs have seen it').toBeHidden();

  await page.keyboard.press('F1');
  await expect(intro).toBeVisible();
  await page.keyboard.down('w');
  expect(await thrustSeen(page, 400), 'the ship holds still under the screen').toBe(false);
  const held = (await state(page)).ship;

  await page.keyboard.press('F1');
  await expect(intro).toBeHidden();
  await expect.poll(async () => (await state(page)).ship.y, { message: 'W, still held, flies once it closes' }).toBeLessThan(held.y - 10);
  await page.keyboard.up('w');

  await page.keyboard.press('F1');
  await expect(intro).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(intro).toBeHidden();
  expect((await state(page)).settingsScreen, 'Esc only closed it').toBe(false);
});

test('F1 over the settings screen shows the intro in its place', async ({ page }) => {
  await page.goto('/');
  await online(page);
  await page.keyboard.press('F2');
  await expect.poll(async () => (await state(page)).settingsScreen).toBe(true);
  await page.keyboard.press('F1');
  await expect.poll(async () => (await state(page)).introScreen).toBe(true);
  expect((await state(page)).settingsScreen).toBe(false);
});

test('Copy link copies the address without its query and says Copied', async ({ page }) => {
  // Firefox grants Playwright no clipboard permission, so the clipboard is a stand-in.
  await page.addInitScript(() => {
    const copied: string[] = [];
    Object.defineProperty(window, 'copied', { value: copied });
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: (text: string): Promise<void> => {
          copied.push(text);

          return Promise.resolve();
        },
      },
    });
  });
  await page.goto('/?wire=json');
  await online(page);
  await page.keyboard.press('F1');
  const copy = page.locator('#intro-copy');
  await expect(copy).toHaveText('Copy link');
  await copy.click();
  await expect(copy).toHaveText('Copied');
  const origin = new URL(page.url()).origin;
  expect(await page.evaluate(() => (window as unknown as { copied: string[] }).copied)).toEqual([`${origin}/`]);
  await expect(page.locator('#intro-link')).toHaveValue(`${origin}/`);
  await expect(copy, 'it goes back after a moment').toHaveText('Copy link', { timeout: 5000 });
});

test.describe('on touch', () => {
  test.use({ hasTouch: true, viewport: { width: 844, height: 390 } });

  /** Taps the game's canvas at (x, y) in CSS pixels. */
  const tap = async (page: Page, x: number, y: number): Promise<void> => {
    await page.evaluate(
      ([clientX, clientY]) => {
        const canvas = document.querySelector('#game canvas');
        if (canvas === null) {
          throw new Error('no canvas');
        }
        const t = new Touch({ identifier: 1, target: canvas, clientX, clientY });
        for (const kind of ['touchstart', 'touchend'] as const) {
          canvas.dispatchEvent(new TouchEvent(kind, { touches: kind === 'touchend' ? [] : [t], changedTouches: [t], cancelable: true, bubbles: true }));
        }
      },
      [x, y] as const,
    );
  };

  test('the Help button opens the intro with the touch controls, and a tap beside it closes it', async ({ page }) => {
    await page.goto('/?touch=1');
    await online(page);
    await expect.poll(async () => (await state(page)).touchButtons).toContain('help');
    const help = touchButtons({ width: 844, height: 390, dpr: 1, down: false, canRespawn: false, beside: undefined, charges: 0, squadron: true, fullscreen: undefined }).find(
      (b) => b.button === 'help',
    );
    if (help === undefined) {
      throw new Error('no Help button');
    }
    await tap(page, help.x + help.width / 2, help.y + help.height / 2);
    const intro = page.locator('#intro-form');
    await expect(intro).toBeVisible();
    await expect(page.locator('#intro-controls h2')).toHaveText(['Fly and fight', 'When your ship is down', 'Map and screens']);
    await expect(page.locator('#intro-controls kbd'), 'no keycaps on touch').toHaveCount(0);
    expect((await state(page)).touchButtons, 'no buttons over it').toEqual([]);

    // Beside it: the margin below the screen.
    await tap(page, 422, 386);
    await expect(intro).toBeHidden();
  });
});
