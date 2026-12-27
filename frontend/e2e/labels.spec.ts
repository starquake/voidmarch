import { expect, otherPlayer, test } from './fixtures.ts';
import { state } from './hunt.ts';

import { PART_NAMES } from '../src/sim/parts.ts';

/** What one task of play, a socket message or an animation frame, did with the canvas texts. */
interface HandlerTexts {
  /** The words of every text it drew, in order. */
  drawn: string[];
  /** The words of each text it drew more than once. */
  twice: string[];
  /** How many times Phaser measured a font's height for a new text. */
  fontMeasures: number;
}

declare global {
  interface Window {
    handlerTexts?: HandlerTexts[];
  }
}

test('play draws each new label once, and measures no font: the boot did (#575)', async ({ page, browser, baseURL }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    const handlers: HandlerTexts[] = [];
    window.handlerTexts = handlers;
    let draws: Map<HTMLCanvasElement | OffscreenCanvas, string[]> | undefined;
    let fontMeasures = 0;
    let playing = false;
    const proto = CanvasRenderingContext2D.prototype;
    const fillText = Reflect.get<CanvasRenderingContext2D, 'fillText'>(proto, 'fillText');
    proto.fillText = function (this: CanvasRenderingContext2D, text: string, x: number, y: number, maxWidth?: number): void {
      if (playing) {
        draws?.set(this.canvas, [...(draws.get(this.canvas) ?? []), text]);
      }
      if (maxWidth === undefined) {
        fillText.call(this, text, x, y);
      } else {
        fillText.call(this, text, x, y, maxWidth);
      }
    };
    const measureText = Reflect.get<CanvasRenderingContext2D, 'measureText'>(proto, 'measureText');
    proto.measureText = function (this: CanvasRenderingContext2D, text: string): TextMetrics {
      // Phaser measures a new text's font with its test string, "|MÉqgy".
      if (playing && draws !== undefined && text.startsWith('|M')) {
        fontMeasures++;
      }

      return measureText.call(this, text);
    };
    /** Runs one task, a socket message or an animation frame, and keeps what it did with the texts. */
    const track = <T>(task: () => T): T => {
      if (draws !== undefined) {
        return task();
      }
      draws = new Map();
      fontMeasures = 0;
      try {
        return task();
      } finally {
        const drawn = [...draws.values()];
        if (drawn.length > 0 || fontMeasures > 0) {
          handlers.push({
            drawn: drawn.flat(),
            twice: drawn.filter((texts) => texts.length > 1).map((texts) => texts.join(' | ')),
            fontMeasures,
          });
        }
        draws = undefined;
      }
    };
    const requestFrame = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback: FrameRequestCallback): number =>
      requestFrame((time) => {
        track(() => {
          callback(time);
        });
      });
    const handler = Object.getOwnPropertyDescriptor(WebSocket.prototype, 'onmessage');
    Object.defineProperty(WebSocket.prototype, 'onmessage', {
      configurable: true,
      get(this: WebSocket) {
        return handler?.get?.call(this) as unknown;
      },
      set(this: WebSocket, receive: ((this: WebSocket, event: MessageEvent) => unknown) | null) {
        handler?.set?.call(
          this,
          receive === null
            ? null
            : function (this: WebSocket, event: MessageEvent): unknown {
                return track(() => receive.call(this, event));
              },
        );
      },
    });
    // Only play counts: the boot measures and draws as it likes.
    document.addEventListener('DOMContentLoaded', () => {
      const strip = document.querySelector<HTMLElement>('#loading-strip');
      if (strip === null) {
        return;
      }
      let shown = !strip.hidden;
      new MutationObserver(() => {
        shown ||= !strip.hidden;
        if (shown && strip.hidden) {
          playing = true;
        }
      }).observe(strip, { attributes: true, attributeFilter: ['hidden'] });
    });
  });
  await page.goto('/');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
  // The test map keeps a derelict near home, and its Frigate holds another; the first snapshot draws their labels.
  await expect.poll(async () => (await state(page)).derelicts.length).toBeGreaterThan(0);

  // Another player's ship comes with a name and a weapon line.
  const name = `Labels${String(Date.now() % 100000)}`;
  const other = await otherPlayer(browser, baseURL ?? '', name);
  try {
    await expect.poll(async () => (await state(page)).net.others.some((o) => o.name === name)).toBe(true);
    await expect
      .poll(() => page.evaluate((n) => window.handlerTexts?.some((h) => h.drawn.some((t) => t.startsWith(n))) ?? false, name), {
        message: "the other ship's name label",
      })
      .toBe(true);
    await expect
      .poll(() => page.evaluate((parts) => window.handlerTexts?.some((h) => h.drawn.some((t) => parts.includes(t))) ?? false, Object.values(PART_NAMES)), {
        message: "the other ship's weapon line",
      })
      .toBe(true);
  } finally {
    await other.context().close();
  }

  const handlers = await page.evaluate(() => window.handlerTexts ?? []);
  expect(
    handlers.some((h) => h.drawn.some((t) => t.startsWith('DERELICT'))),
    "a derelict's label",
  ).toBe(true);
  expect(
    handlers.flatMap((h) => h.twice),
    'texts drawn more than once in one message or frame',
  ).toEqual([]);
  expect(
    handlers.reduce((sum, h) => sum + h.fontMeasures, 0),
    "Phaser's measures of a font for a new text, in play",
  ).toBe(0);
});
