import type { Page } from '@playwright/test';

/** Sends a touch event to the game's canvas at (x, y) in CSS pixels, for touch id. */
export async function touch(page: Page, type: 'touchstart' | 'touchmove' | 'touchend', id: number, x: number, y: number): Promise<void> {
  await page.evaluate(
    ([kind, identifier, clientX, clientY]) => {
      const canvas = document.querySelector('#game canvas');
      if (canvas === null) {
        throw new Error('no canvas');
      }
      const t = new Touch({ identifier, target: canvas, clientX, clientY });
      canvas.dispatchEvent(
        new TouchEvent(kind, { touches: kind === 'touchend' ? [] : [t], changedTouches: [t], cancelable: true, bubbles: true }),
      );
    },
    [type, id, x, y] as const,
  );
}

/** A tap on the canvas at (x, y) in CSS pixels. */
export async function tap(page: Page, id: number, x: number, y: number): Promise<void> {
  await touch(page, 'touchstart', id, x, y);
  await touch(page, 'touchend', id, x, y);
}
