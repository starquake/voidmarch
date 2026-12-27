import { expect, test } from './fixtures.ts';
import { state } from './hunt.ts';

declare global {
  interface Window {
    /** Each character beyond ASCII a canvas measured, with the fonts it was measured in, as "font|character". */
    glyphsAtBoot?: Set<string>;
    glyphsInPlay?: Set<string>;
    /** Every text measured that holds an arrow, at boot or in play. */
    arrowTexts?: string[];
  }
}

test('the texts of play measure no character their font lacks for the first time: the boot did (#564)', async ({ page }) => {
  await page.addInitScript(() => {
    const atBoot = new Set<string>();
    const inPlay = new Set<string>();
    window.glyphsAtBoot = atBoot;
    window.glyphsInPlay = inPlay;
    const arrowTexts: string[] = [];
    window.arrowTexts = arrowTexts;
    let playing = false;
    const proto = CanvasRenderingContext2D.prototype;
    const measureText = Reflect.get<CanvasRenderingContext2D, 'measureText'>(proto, 'measureText');
    proto.measureText = function (this: CanvasRenderingContext2D, text: string): TextMetrics {
      // The fonts without the size: the browser looks for a font with a missing character once per list of fonts.
      const fonts = this.font.replace(/^.*?\d+(\.\d+)?px\s+/, '');
      if (text.includes('→')) {
        arrowTexts.push(text);
      }
      for (const character of text) {
        if (character.charCodeAt(0) > 0x7f) {
          (playing ? inPlay : atBoot).add(`${fonts}|${character}`);
        }
      }

      return measureText.call(this, text);
    };
    document.addEventListener('DOMContentLoaded', () => {
      const strip = document.querySelector<HTMLElement>('#loading-strip');
      if (strip === null) {
        return;
      }
      let shown = !strip.hidden;
      new MutationObserver(() => {
        shown ||= !strip.hidden;
        playing ||= shown && strip.hidden === true;
      }).observe(strip, { attributes: true, attributeFilter: ['hidden'] });
    });
  });
  await page.goto('/');
  await page.waitForFunction(() => window.voidmarch?.net.status === 'online');
  // The line under the minimap names the squadron's mission with an arrow, which the game's fonts lack.
  await expect.poll(async () => (await state(page)).mission).not.toBeUndefined();
  // The mission line, "Alpha → C3", unlike the warm-up's characters; measured in play, or at boot if the mission came that early.
  await page.waitForFunction(() => window.arrowTexts?.some((t) => t.includes(' → ')));
  // The full map's legend marks the squadrons, the bosses and the ships with shapes.
  await page.keyboard.press('m');
  await expect.poll(async () => (await state(page)).mapOpen).toBe(true);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.keyboard.press('m');

  const { atBoot, inPlay } = await page.evaluate(() => ({ atBoot: [...(window.glyphsAtBoot ?? [])], inPlay: [...(window.glyphsInPlay ?? [])] }));
  expect(
    inPlay.filter((g) => g.endsWith('|▲')),
    "the legend's boss mark, measured as the map opened",
  ).not.toEqual([]);
  expect(
    inPlay.filter((g) => !atBoot.includes(g)),
    'characters measured for the first time during play',
  ).toEqual([]);
});
