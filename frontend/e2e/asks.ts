import type { Page } from '@playwright/test';

interface Asks {
  fullscreen: number;
  lock: number;
}

declare global {
  interface Window {
    /** How often the page asked for fullscreen and for the pointer lock (#408). */
    voidmarchAsks?: Asks;
  }
}

/**
 * Counts every page's requests for fullscreen and the pointer lock from now
 * on, so a spec can show the game never asked, with no wait for a browser
 * that grants one late.
 */
export async function countAsks(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const asks: Asks = { fullscreen: 0, lock: 0 };
    window.voidmarchAsks = asks;
    const fullscreen = Object.getOwnPropertyDescriptor(Element.prototype, 'requestFullscreen')?.value as ((this: Element, options?: FullscreenOptions) => Promise<void>) | undefined;
    if (fullscreen !== undefined) {
      Element.prototype.requestFullscreen = function (this: Element, options?: FullscreenOptions): Promise<void> {
        asks.fullscreen += 1;

        return fullscreen.call(this, options);
      };
    }
    const lock = Object.getOwnPropertyDescriptor(Element.prototype, 'requestPointerLock')?.value as ((this: Element, options?: PointerLockOptions) => Promise<void>) | undefined;
    if (lock !== undefined) {
      Element.prototype.requestPointerLock = function (this: Element, options?: PointerLockOptions): Promise<void> {
        asks.lock += 1;

        return lock.call(this, options);
      };
    }
  });
}

/** The requests the page has made since it loaded; it fails where countAsks didn't run, so a zero always means none. */
export async function asks(page: Page): Promise<Asks> {
  const counted = await page.evaluate(() => window.voidmarchAsks);
  if (counted === undefined) {
    throw new Error('countAsks did not run on this page');
  }

  return counted;
}
