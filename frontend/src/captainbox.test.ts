import assert from 'node:assert/strict';
import { test } from 'node:test';

import { boxPlace, CaptainBox, type Around } from './captainbox.ts';

const NO_CARDS = { right: 0, above: Infinity };
const desktop: Around = { gauge: { right: 412, height: 60, below: 12 }, cards: NO_CARDS, downPanel: undefined };
const phone: Around = { gauge: { right: 408, height: 54, below: 12 }, cards: NO_CARDS, downPanel: undefined };
const BIG = { width: 402, height: 77 };
const SMALL = { width: 302, height: 58 };

test("the captain's box sits beside the gauge, on the same line", () => {
  assert.deepEqual(boxPlace(desktop, BIG, 1280), { left: 440, bottom: 12, width: 402 });
});

test("on a screen without room beside it, the box sits above the gauge, clear of both thumbs", () => {
  assert.deepEqual(boxPlace(phone, SMALL, 667), { left: 198.25, bottom: 74, width: 302 });
  assert.deepEqual(boxPlace({ ...phone, gauge: { right: 200, height: 54, below: 12 } }, SMALL, 400), { left: 12, bottom: 74, width: 302 });
});

test('cards that come down to the box narrow it, and it stays out of the right thumb\'s quarter', () => {
  assert.deepEqual(boxPlace({ ...phone, cards: { right: 236, above: 150 } }, SMALL, 667), { left: 198.25, bottom: 74, width: 302 }, 'high enough');
  assert.deepEqual(boxPlace({ ...phone, cards: { right: 236, above: 100 } }, SMALL, 667), { left: 244, bottom: 74, width: 256.25 });
  assert.deepEqual(boxPlace({ ...desktop, cards: { right: 260, above: 20 } }, BIG, 1280), { left: 440, bottom: 12, width: 402 }, 'beside the gauge, no card is near');
});

test("while the ship is down, the box takes the gauge's place, left of the panel in the middle", () => {
  assert.deepEqual(boxPlace({ ...desktop, downPanel: 490 }, BIG, 1280), { left: 12, bottom: 12, width: 402 });
  assert.deepEqual(boxPlace({ ...phone, downPanel: 243 }, SMALL, 667), { left: 12, bottom: 12, width: 223 });
});

/** A page with the box and a gauge that hides, as far as the box asks. */
function page(): { doc: Document; box: { hidden: boolean; style: Record<string, string> }; gauge: { shown: boolean } } {
  const gauge = { shown: true };
  const element = (rect: () => object): object => ({
    hidden: true,
    textContent: '',
    dataset: {},
    style: { setProperty: () => undefined },
    classList: { toggle: () => undefined },
    offsetWidth: BIG.width,
    offsetHeight: BIG.height,
    getBoundingClientRect: rect,
  });
  const box = element(() => ({}));
  const gaugeElement = element(() => (gauge.shown ? { right: 412, height: 60, width: 400, bottom: 708 } : { right: 0, height: 0, width: 0, bottom: 0 }));
  const other = element(() => ({ right: 0, width: 0, bottom: 0 }));
  const doc = { querySelector: (id: string) => (id === '#captain' ? box : id === '#hud-gauge' ? gaugeElement : other) };

  return { doc: doc as unknown as Document, box: box as { hidden: boolean; style: Record<string, string> }, gauge };
}

test('a first line that comes while the ship is down keeps clear of the gauge once it is up again', (t) => {
  const before = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { value: { innerWidth: 1280, innerHeight: 720 }, configurable: true });
  t.after(() => {
    if (before === undefined) {
      Reflect.deleteProperty(globalThis, 'window');
    } else {
      Object.defineProperty(globalThis, 'window', before);
    }
  });
  const { doc, box, gauge } = page();
  gauge.shown = false;
  const captain = new CaptainBox(doc);
  const talking = { line: { who: 'Somebody, Somewhere', text: 'Ha', fleet: 'klaed', row: 0, mood: 'normal', pitch: 1, last: false } as const, letters: 2 };
  captain.show(talking, false, 490);
  assert.equal(box.style.left, '12px', "in the hidden gauge's place");
  gauge.shown = true;
  captain.show(talking, false, undefined);
  assert.equal(box.style.left, '440px', 'beside the gauge');
});
