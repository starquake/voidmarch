import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  HINT_IDS,
  HINT_INPUTS,
  Hints,
  anyOnScreen,
  calloutFor,
  calloutKind,
  hintPlain,
  hintText,
  hullHitPastShield,
  newPartCallout,
  type HintId,
  type HintInput,
  type HintsSaved,
} from './hints.ts';
import { defaultUnlocks, type PartId } from './parts.ts';
import { HINT_MS, HINT_RETURN_MS } from './tuning.ts';

/** A queue of hints with what it saved last. */
function hints(saved: HintsSaved<string> = { on: true, seen: [] }): { hints: Hints; saved: () => HintsSaved | undefined } {
  let last: HintsSaved | undefined;
  const h = new Hints(saved, (s) => {
    last = s;
  });

  return { hints: h, saved: () => last };
}

const FRAME_MS = 100;

test('each hint has its words, and the touch words where a key would be wrong', () => {
  const words = (id: HintId, input: HintInput, part = ''): string => hintPlain(hintText(id, input, part));
  assert.equal(words('map', 'mouseKept'), 'Press M for the map of all sectors');
  assert.equal(words('map', 'mouseFree'), 'Press M for the map of all sectors');
  assert.equal(words('map', 'touch'), 'Tap the small map to open the big one');
  assert.equal(words('pickup', 'mouseKept'), 'Fly over a part to take it');
  assert.equal(words('frontShield', 'mouseFree'), 'Your front shield stops shots from where you aim');
  assert.equal(words('revive', 'touch'), 'Stay close to a downed friend to revive them');
  assert.equal(words('newShield', 'touch', 'Round Shield'), 'New shield: Round Shield\nTap here to switch.');
  assert.deepEqual(hintText('map', 'mouseKept').line, ['Press ', { key: 'M' }, ' for the map of all sectors']);
  for (const id of HINT_IDS) {
    for (const input of HINT_INPUTS) {
      assert.match(words(id, input, 'Rockets'), /^[\x20-\x7e\n]+$/, `${id} stays ASCII, so the fonts have every glyph`);
    }
  }
});

test('a callout offers a click on it only while the mouse is free: kept in the window, a click fires', () => {
  const words = (id: HintId, input: HintInput, part: string): string => hintPlain(hintText(id, input, part));
  assert.equal(words('newWeapon', 'mouseFree', 'Rockets'), 'New weapon: Rockets\nPress 1 or click here to switch.');
  assert.equal(words('newEngine', 'mouseFree', 'Burst Engine'), 'New engine: Burst Engine\nPress 2 or click here to switch.');
  assert.equal(words('newWeapon', 'mouseKept', 'Rockets'), 'New weapon: Rockets\nPress 1 to switch.');
  assert.equal(words('newShield', 'mouseKept', 'Round Shield'), 'New shield: Round Shield\nPress 3 to switch.');
  assert.deepEqual(hintText('newEngine', 'mouseKept').line, ['Press ', { key: '2' }, ' to switch.']);
});

test('a hint shows once its moment comes, for HINT_MS, and is remembered as seen', () => {
  const { hints: h, saved } = hints();
  assert.equal(h.step(FRAME_MS, false), undefined, 'nothing shows before a moment comes');
  h.due('pickup');
  assert.deepEqual(h.step(FRAME_MS, false), { id: 'pickup', part: '' });
  assert.deepEqual(saved(), { on: true, seen: ['pickup'] }, 'seen as soon as it shows');
  for (let ms = FRAME_MS; ms < HINT_MS; ms += FRAME_MS) {
    assert.equal(h.step(FRAME_MS, false)?.id, 'pickup');
  }
  assert.equal(h.step(FRAME_MS, false), undefined, `gone after ${String(HINT_MS)} ms`);
  h.due('pickup');
  assert.equal(h.step(FRAME_MS, false), undefined, 'and never comes back');
});

test('a new part\'s callout shows for HINT_MS, with the part\'s name', () => {
  const { hints: h } = hints();
  h.due('newWeapon', 'Rockets');
  assert.deepEqual(h.step(FRAME_MS, false), { id: 'newWeapon', part: 'Rockets' });
  h.step(HINT_MS - FRAME_MS, false);
  assert.equal(h.shown?.id, 'newWeapon', 'still there just before HINT_MS');
  h.step(FRAME_MS, false);
  assert.equal(h.shown, undefined);
});

test('every hint and callout shows for 20 s, time to finish a fight and read it (#410, decision 13)', () => {
  for (const id of ['map', 'pickup', 'newWeapon'] as const) {
    const { hints: h } = hints();
    h.due(id, 'Rockets');
    h.due(id, 'Rockets');
    assert.equal(h.step(FRAME_MS, false)?.id, id);
    h.due(id, 'Rockets');
    h.step(20_000 - FRAME_MS * 2, false);
    h.due(id, 'Rockets');
    assert.equal(h.step(FRAME_MS, false)?.id, id, `${id} still there just before 20 s`);
    h.due(id, 'Rockets');
    assert.equal(h.step(FRAME_MS, false), undefined, `${id} gone at 20 s`);
  }
});

test('one at a time: the next waits until the one showing is gone', () => {
  const { hints: h } = hints();
  h.due('pickup');
  h.due('newEngine', 'Burst Engine');
  h.due('pickup');
  assert.equal(h.step(FRAME_MS, false)?.id, 'pickup');
  h.step(HINT_MS, false);
  assert.equal(h.shown?.id, 'newEngine', 'the callout follows');
  h.step(HINT_MS, false);
  assert.equal(h.step(FRAME_MS, false), undefined, 'the second pickup moment added nothing');
});

test('while blocked nothing shows, a hint waits for its turn, and one showing pauses', () => {
  const { hints: h, saved } = hints();
  h.due('map');
  assert.equal(h.step(HINT_MS * 2, true), undefined, 'a banner or a screen holds it back');
  assert.equal(saved(), undefined, 'not seen while it waits');
  assert.equal(h.step(FRAME_MS, false)?.id, 'map');
  h.step(HINT_MS / 2, false);
  assert.equal(h.step(HINT_MS * 2, true), undefined, 'hidden under a screen');
  assert.equal(h.step(FRAME_MS, false)?.id, 'map', 'back, as its time stood still');
  h.step(HINT_MS / 2 - FRAME_MS * 2, false);
  assert.equal(h.shown?.id, 'map', 'just before its time is up');
  h.step(FRAME_MS, false);
  assert.equal(h.shown, undefined);
});

test('a hint hidden with little time left comes back for HINT_RETURN_MS, not for a frame', () => {
  const { hints: h } = hints();
  h.due('map');
  h.step(FRAME_MS, false);
  h.step(HINT_MS - FRAME_MS * 2, false);
  h.step(FRAME_MS, true);
  for (let ms = FRAME_MS; ms < HINT_RETURN_MS; ms += FRAME_MS) {
    assert.equal(h.step(FRAME_MS, false)?.id, 'map', `still there ${String(ms)} ms after it came back`);
  }
  assert.equal(h.step(FRAME_MS, false), undefined);
});

test('a moment\'s hint hidden by a block comes back only while its moment lasts', () => {
  const { hints: h, saved } = hints();
  for (let ms = 0; ms <= HINT_RETURN_MS; ms += FRAME_MS) {
    h.due('pickup');
    assert.equal(h.step(FRAME_MS, false)?.id, 'pickup');
  }
  h.due('pickup');
  assert.equal(h.step(FRAME_MS, true), undefined, 'a banner hides it');
  assert.equal(h.step(FRAME_MS, true), undefined, 'a blocked frame without its moment does not end it');
  h.due('pickup');
  assert.equal(h.step(FRAME_MS, false)?.id, 'pickup', 'back, as the part is still on screen');
  assert.equal(h.step(FRAME_MS, false)?.id, 'pickup', 'and it stays while it shows, part or not');
  h.step(FRAME_MS, true);
  assert.equal(h.step(FRAME_MS, false), undefined, 'a squadmate took the part under the next banner');
  h.due('pickup');
  assert.equal(h.step(FRAME_MS, false), undefined, 'shown long enough, it stays seen');
  assert.deepEqual(saved()?.seen, ['pickup']);
});

test('a moment\'s hint cut short by a block, its moment over, can come again', () => {
  const { hints: h, saved } = hints();
  h.due('frontShield');
  assert.equal(h.step(FRAME_MS, false)?.id, 'frontShield');
  for (let ms = 0; ms <= HINT_RETURN_MS; ms += FRAME_MS) h.step(FRAME_MS, true);
  assert.equal(h.step(FRAME_MS, false), undefined, 'its moment ended under the block');
  assert.deepEqual(saved()?.seen, [], 'barely seen, so not used up');
  h.due('frontShield');
  assert.equal(h.step(FRAME_MS, false)?.id, 'frontShield', 'the next hit brings it');
});

test('a moment\'s hint waits only while its moment lasts', () => {
  const { hints: h, saved } = hints();
  h.due('pickup');
  h.step(FRAME_MS, true);
  assert.equal(h.step(FRAME_MS, false), undefined, 'the part went while a banner showed');
  h.due('revive');
  h.step(FRAME_MS, true);
  h.due('revive');
  assert.equal(h.step(FRAME_MS, false)?.id, 'revive', 'the downed ship is still on screen');

  h.step(HINT_MS, false);
  h.due('newWeapon', 'Rockets');
  h.step(FRAME_MS, false);
  h.due('frontShield');
  h.step(FRAME_MS, false);
  h.step(HINT_MS, false);
  assert.equal(h.shown, undefined, 'the hit behind the callout is long past');
  assert.deepEqual(saved()?.seen, ['revive', 'newWeapon'], 'and neither moment counts as seen');
});

test('doing what a hint says hides it, and doing it first means it never shows', () => {
  const { hints: h, saved } = hints();
  h.due('map');
  h.step(FRAME_MS, false);
  h.done('map');
  assert.equal(h.step(FRAME_MS, false), undefined, 'gone at once');

  h.done('pickup');
  assert.deepEqual(saved()?.seen, ['map', 'pickup']);
  h.due('pickup');
  assert.equal(h.step(FRAME_MS, false), undefined, 'done before its moment');

  h.due('revive');
  h.done('revive');
  assert.equal(h.step(FRAME_MS, false), undefined, 'done while it waited');
});

test('using a slot before its callout came uses nothing up', () => {
  const { hints: h, saved } = hints();
  h.done('newWeapon');
  assert.equal(saved(), undefined, 'a press of 1 with one weapon changes nothing');
  h.due('newWeapon', 'Rockets');
  assert.equal(h.step(FRAME_MS, false)?.id, 'newWeapon');
  h.done('newWeapon');
  assert.equal(h.step(FRAME_MS, false), undefined, 'pressing 1 now takes it away');
  h.due('newShield', 'Round Shield');
  h.done('newShield');
  assert.equal(h.step(FRAME_MS, false), undefined, 'used while it waited');
  assert.deepEqual(saved()?.seen, ['newWeapon', 'newShield']);
});

test('a hint seen before, in an earlier visit, never shows', () => {
  const { hints: h } = hints({ on: true, seen: ['map', 'newWeapon', 'gone'] });
  h.due('map');
  h.due('newWeapon', 'Rockets');
  assert.equal(h.step(FRAME_MS, false), undefined);
  assert.deepEqual(h.seen, ['map', 'newWeapon'], 'an id this version doesn\'t know is dropped');
});

test('off, no hint shows; on again, every hint shows once more', () => {
  const { hints: h, saved } = hints({ on: true, seen: ['map'] });
  h.due('pickup');
  h.step(FRAME_MS, false);
  h.setOn(false);
  assert.equal(h.on, false);
  assert.deepEqual(saved(), { on: false, seen: ['map', 'pickup'] });
  assert.equal(h.step(FRAME_MS, false), undefined, 'the one showing goes');
  h.due('revive');
  assert.equal(h.step(FRAME_MS, false), undefined, 'and none comes');
  h.setOn(true);
  assert.deepEqual(saved(), { on: true, seen: [] });
  h.due('map');
  assert.equal(h.step(FRAME_MS, false)?.id, 'map');
});

test('each slot has its callout, and each callout its slot', () => {
  assert.deepEqual(
    (['weapon', 'engine', 'shield'] as const).map((kind) => calloutKind(calloutFor(kind))),
    ['weapon', 'engine', 'shield'],
  );
  assert.equal(calloutKind('map'), undefined);
});

test('a new part gets its kind\'s callout once the player owns two of that kind', () => {
  const unlocks = new Map<PartId, number>(defaultUnlocks());
  unlocks.set('rockets', 0);
  assert.deepEqual(newPartCallout('rockets', unlocks), { id: 'newWeapon', part: 'Rockets' });
  unlocks.set('burst', 1);
  assert.deepEqual(newPartCallout('burst', unlocks), { id: 'newEngine', part: 'Super Burst Engine' });
  unlocks.set('round', 0);
  assert.deepEqual(newPartCallout('round', unlocks), { id: 'newShield', part: 'Round Shield' });
  const alone = new Map<PartId, number>([['zapper', 0]]);
  assert.equal(newPartCallout('zapper', alone), undefined, 'one weapon has nothing to switch to');
});

test('the hull is hit past the shield when the shield had a whole charge and didn\'t absorb it', () => {
  assert.equal(hullHitPastShield(false, 2), true, 'a shot from behind');
  assert.equal(hullHitPastShield(false, 1), true, 'one charge left still covers the front');
  assert.equal(hullHitPastShield(false, 0.5), false, 'half a charge stops nothing, so a shot from the front hits the hull too');
  assert.equal(hullHitPastShield(false, 0), false, 'the shield was down');
  assert.equal(hullHitPastShield(true, 2), false, 'the shield took it');
});

test('a point is on screen inside the view', () => {
  const view = { x: 100, y: 50, width: 640, height: 360 };
  assert.equal(anyOnScreen([], view), false);
  assert.equal(anyOnScreen([{ x: 99, y: 60 }], view), false);
  assert.equal(anyOnScreen([{ x: 99, y: 60 }, { x: 740, y: 410 }], view), true);
  assert.equal(anyOnScreen([{ x: 300, y: 411 }], view), false);
});
