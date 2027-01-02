import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  HINT_IDS,
  HINT_INPUTS,
  Hints,
  anyOnScreen,
  calloutFor,
  calloutKind,
  choosesParts,
  hasSecondStep,
  hintPlain,
  hintText,
  hullHitPastShield,
  mouseMatters,
  newPartCallout,
  type HintId,
  type HintInput,
  type HintsSaved,
} from './hints.ts';
import { defaultUnlocks, type PartId } from './parts.ts';
import { HINT_GAP_MS, HINT_MS, HINT_READ_MS, HINT_RETURN_MS } from './tuning.ts';

/** A queue of hints with what it saved last. */
function hints(saved: HintsSaved<string> = { on: true, seen: [] }): { hints: Hints; saved: () => HintsSaved | undefined } {
  let last: HintsSaved | undefined;
  const h = new Hints(saved, (s) => {
    last = s;
  });

  return { hints: h, saved: () => last };
}

const FRAME_MS = 100;

test("each hint has #606's words, and the touch words where a key would be wrong (decision 12)", () => {
  const words = (id: HintId, input: HintInput, part = ''): string => hintPlain(hintText(id, input, part));
  const expected: readonly [HintId, string, string][] = [
    ['arrow', 'Follow the gold arrow to your mission.', 'Follow the gold arrow to your mission.'],
    ['clear', 'Destroy all enemies here to clear the sector.', 'Destroy all enemies here to clear the sector.'],
    ['map', 'Press M to open the map. You can choose another mission there.', 'Tap the small map to open it. You can choose another mission there.'],
    ['pickup', 'Fly over a part to take it.', 'Fly over a part to take it.'],
    [
      'frontShield',
      'Aim at the enemy. Your shield only protects the front of your ship.',
      'Aim at the enemy. Your shield only protects the front of your ship.',
    ],
    ['gun', 'The Big Space Gun charges for a moment before each shot. Hold to keep firing.', 'The Big Space Gun charges for a moment before each shot. Hold to keep firing.'],
    ['revive', 'Stay next to your friend to bring them back.', 'Stay next to your friend to bring them back.'],
    [
      'rescue',
      'Save this ship to get a respawn next to a friend. Destroy the guards, then stay next to it.',
      'Save this ship to get a respawn next to a friend. Destroy the guards, then stay next to it.',
    ],
    [
      'respawn',
      'You can now respawn next to a friend in your squadron. Press J when your ship is down.',
      'You can now respawn next to a friend in your squadron. Tap Respawn beside when your ship is down.',
    ],
    [
      'forceField',
      'Clear 4 sectors of this ring. Then destroy the Dreadnought to open the force field.',
      'Clear 4 sectors of this ring. Then destroy the Dreadnought to open the force field.',
    ],
    ['comeBack', 'Most enemies you destroyed stay gone. Come back later for the rest.', 'Most enemies you destroyed stay gone. Come back later for the rest.'],
  ];
  assert.deepEqual([...expected.map(([id]) => id), 'parts'].sort(), HINT_IDS.filter((id) => calloutKind(id) === undefined).sort(), 'parts has a test of its own');
  for (const [id, keys, touch] of expected) {
    assert.equal(words(id, 'mouseKept'), keys, id);
    assert.equal(words(id, 'mouseFree'), keys, id);
    assert.equal(words(id, 'touch'), touch, `${id} on touch`);
  }
  assert.equal(words('newShield', 'touch', 'Round Shield'), 'New shield: Round Shield\nTap here to switch.');
  assert.deepEqual(hintText('map', 'mouseKept').line, ['Press ', { key: 'M' }, ' to open the map. You can choose another mission there.']);
  assert.deepEqual(hintText('respawn', 'mouseFree').line, ['You can now respawn next to a friend in your squadron. Press ', { key: 'J' }, ' when your ship is down.']);
  for (const id of HINT_IDS) {
    for (const input of HINT_INPUTS) {
      assert.match(words(id, input, 'Rockets'), /^[\x20-\x7e\n]+$/, `${id} stays ASCII, so the fonts have every glyph`);
    }
  }
});

test('two hints have other words once their first step is done: no guards left, and the Dreadnought awake (#606, decision 34)', () => {
  const expected: Partial<Record<HintId, string>> = {
    rescue: 'Stay next to this ship to save it. You get a respawn next to a friend.',
    forceField: 'The Dreadnought is awake. Find it on the map and destroy it to open the force field.',
  };
  for (const id of HINT_IDS) {
    for (const input of HINT_INPUTS) {
      const first = hintPlain(hintText(id, input, 'Rockets'));
      assert.equal(hintPlain(hintText(id, input, 'Rockets', true)), expected[id] ?? first, `${id} on ${input}`);
      assert.equal(hasSecondStep(id), expected[id] !== undefined, id);
    }
  }
});

test('a hint that is over goes if it shows, and uses nothing up while it waits or when barely seen (#606, decision 34)', () => {
  const waits = hints();
  waits.hints.due('revive');
  waits.hints.over('revive');
  assert.equal(waits.hints.step(FRAME_MS, false), undefined, 'it waits no more');
  assert.deepEqual(waits.hints.seen, []);
  waits.hints.due('revive');
  assert.equal(waits.hints.step(FRAME_MS, false)?.id, 'revive', 'the next friend down brings it');
  waits.hints.over('revive');
  assert.equal(waits.hints.shown, undefined, 'gone at once');
  assert.deepEqual(waits.saved()?.seen, [], 'barely seen, so not used up');

  const shown = hints();
  shown.hints.due('revive');
  shown.hints.step(FRAME_MS, false);
  shown.hints.step(HINT_RETURN_MS, false);
  shown.hints.over('map');
  assert.equal(shown.hints.shown?.id, 'revive', 'another hint stays');
  shown.hints.over('revive');
  assert.equal(shown.hints.step(FRAME_MS, false), undefined);
  assert.deepEqual(shown.saved()?.seen, ['revive'], 'seen long enough');
  shown.hints.due('map');
  assert.equal(shown.hints.step(FRAME_MS, false), undefined, 'and the pause starts');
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
  assert.equal(h.step(FRAME_MS, false)?.id, 'pickup');
  h.due('newEngine', 'Burst Engine');
  h.due('pickup');
  assert.equal(h.step(FRAME_MS, false)?.id, 'pickup', 'even a callout waits for the one showing');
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

test('the gold arrow hint that the news of an attack hides is gone after the news, and comes again only if it was barely seen (#606, decision 32)', () => {
  for (const { shownMs, again } of [
    { shownMs: HINT_RETURN_MS, again: false },
    { shownMs: HINT_RETURN_MS - FRAME_MS, again: true },
  ]) {
    const { hints: h } = hints();
    h.due('arrow');
    assert.equal(h.step(FRAME_MS, false)?.id, 'arrow');
    h.due('arrow');
    h.step(shownMs, false);
    assert.equal(h.step(FRAME_MS, true), undefined, 'the news of the attack replaces it');
    assert.equal(h.step(FRAME_MS, false), undefined, 'and it stays away while the attack runs');
    h.step(HINT_GAP_MS, false);
    h.due('arrow');
    assert.equal(h.step(FRAME_MS, false)?.id, again ? 'arrow' : undefined, 'after the attack');
  }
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

test('a hint done while it shows goes once it showed HINT_READ_MS, 4 s to read its words, so a shot right away does not flash it (#606, after the test of #611)', () => {
  assert.equal(HINT_READ_MS, 4000, 'time to read 14 words');
  const { hints: h } = hints();
  h.due('gun');
  assert.equal(h.step(FRAME_MS, false)?.id, 'gun');
  h.doneOnceRead('gun');
  assert.equal(h.step(HINT_READ_MS - FRAME_MS, false)?.id, 'gun', 'still there: too short to read');
  assert.equal(h.step(FRAME_MS, false), undefined, 'gone once read');
  h.due('gun');
  assert.equal(h.step(HINT_MS, false), undefined, 'seen');
  const late = hints().hints;
  late.due('gun');
  late.step(FRAME_MS, false);
  late.step(HINT_READ_MS, false);
  late.doneOnceRead('gun');
  assert.equal(late.step(FRAME_MS, false), undefined, 'read already: gone at once');
  const early = hints().hints;
  early.doneOnceRead('gun');
  early.due('gun');
  assert.equal(early.step(FRAME_MS, false)?.id, 'gun', 'a shot before it came uses nothing up');
});

test('a shot while the gun hint waits behind another hint or news leaves it waiting: only a shot while it shows ends it', () => {
  const { hints: h } = hints();
  h.due('map');
  assert.equal(h.step(FRAME_MS, false)?.id, 'map');
  h.due('gun');
  assert.equal(h.step(FRAME_MS, false)?.id, 'map', 'one at a time');
  h.doneOnceRead('gun');
  h.due('gun');
  assert.equal(h.step(FRAME_MS, true), undefined, 'news blocks it');
  h.doneOnceRead('gun');
  h.done('map');
  h.due('gun');
  assert.equal(h.step(FRAME_MS, false)?.id, 'gun', 'still waiting, so it comes');
  assert.equal(h.seen.includes('gun'), true);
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

/** What each hint is (#606, decision 16): a moment's waits only while it lasts, and one that helps only right then skips the pause. */
const KINDS: Readonly<Record<HintId, { moment: boolean; atOnce: boolean }>> = {
  arrow: { moment: true, atOnce: false },
  clear: { moment: true, atOnce: true },
  map: { moment: false, atOnce: false },
  pickup: { moment: true, atOnce: false },
  frontShield: { moment: true, atOnce: false },
  newWeapon: { moment: false, atOnce: true },
  newEngine: { moment: false, atOnce: true },
  newShield: { moment: false, atOnce: true },
  gun: { moment: true, atOnce: true },
  revive: { moment: true, atOnce: false },
  rescue: { moment: true, atOnce: false },
  respawn: { moment: true, atOnce: false },
  forceField: { moment: true, atOnce: true },
  comeBack: { moment: false, atOnce: false },
  parts: { moment: true, atOnce: false },
};

test('a moment\'s hint waits only while its moment lasts; any other waits until its turn', () => {
  for (const id of HINT_IDS) {
    const { hints: h } = hints();
    h.due(id, 'Rockets');
    h.step(FRAME_MS, true);
    assert.equal(h.step(FRAME_MS, false)?.id, KINDS[id].moment ? undefined : id, id);
  }
});

test('at least HINT_GAP_MS between two hints, so they never become a stream (#606, decision 16)', () => {
  const { hints: h } = hints();
  h.due('map');
  assert.equal(h.step(FRAME_MS, false)?.id, 'map');
  h.due('comeBack');
  h.step(HINT_MS, false);
  assert.equal(h.shown, undefined, 'the map hint went');
  for (let ms = FRAME_MS; ms < HINT_GAP_MS; ms += FRAME_MS) {
    assert.equal(h.step(FRAME_MS, false), undefined, `still waiting ${String(ms)} ms after it`);
  }
  assert.equal(h.step(FRAME_MS, false)?.id, 'comeBack');
});

test('the pause starts again when a hint is done, but not after one barely seen', () => {
  const { hints: h } = hints();
  h.due('map');
  h.step(FRAME_MS, false);
  h.done('map');
  h.due('comeBack');
  assert.equal(h.step(HINT_GAP_MS - FRAME_MS, false), undefined);
  assert.equal(h.step(FRAME_MS, false)?.id, 'comeBack');
});

test('a moment\'s hint that a block cut short starts the pause only if it was seen long enough to be used up', () => {
  for (const { shownMs, usedUp } of [
    { shownMs: HINT_RETURN_MS, usedUp: true },
    { shownMs: HINT_RETURN_MS - FRAME_MS, usedUp: false },
  ]) {
    const { hints: h } = hints();
    h.due('pickup');
    assert.equal(h.step(FRAME_MS, false)?.id, 'pickup');
    h.due('pickup');
    h.step(shownMs, false);
    h.due('pickup');
    assert.equal(h.step(FRAME_MS, true), undefined, 'a block hides it');
    // The block goes, and the part is gone: its moment is over.
    h.due('map');
    assert.equal(h.step(FRAME_MS, false)?.id, usedUp ? undefined : 'map', usedUp ? 'used up, so the pause starts' : 'barely seen, so no pause');
    assert.equal(h.seen.includes('pickup'), usedUp);
    if (usedUp) {
      assert.equal(h.step(HINT_GAP_MS - 2 * FRAME_MS, false), undefined);
      assert.equal(h.step(FRAME_MS, false)?.id, 'map', 'after the pause');
    }
  }
});

test('a callout, the gun\'s, the force field\'s and clearing the sector\'s hints skip the pause and the queue: they help only right then', () => {
  for (const id of HINT_IDS) {
    const { hints: h } = hints();
    h.due('map');
    h.step(FRAME_MS, false);
    h.step(HINT_MS, false);
    h.due('comeBack');
    h.due(id, 'Rockets');
    assert.equal(h.step(FRAME_MS, false)?.id, KINDS[id].atOnce ? id : undefined, id);
  }
});

test('a hint due at once skips the pause and the queue, also when it waited already; over, it forgets that (#606, decision 35)', () => {
  const afterMap = (): Hints => {
    const { hints: h } = hints();
    h.due('map');
    h.step(FRAME_MS, false);
    h.step(HINT_MS, false);
    h.due('comeBack');
    h.due('respawn');
    assert.equal(h.step(FRAME_MS, false), undefined, 'a respawn from before waits for the pause');

    return h;
  };
  const h = afterMap();
  h.due('respawn', '', true);
  assert.equal(h.step(FRAME_MS, true), undefined, 'the news shows first');
  h.due('respawn');
  assert.equal(h.step(FRAME_MS, false)?.id, 'respawn', 'then the hint, though it is due as usual by now');

  const left = afterMap();
  left.due('respawn', '', true);
  left.over('respawn');
  left.due('respawn');
  assert.equal(left.step(FRAME_MS, false), undefined, 'the squadmate left and another came: no longer right after the save');
});

test('the gold arrow hint goes before the others that waited longer, but not before one due at once (#606, decision 35)', () => {
  const { hints: h } = hints();
  h.due('respawn');
  h.due('arrow');
  assert.equal(h.step(FRAME_MS, false)?.id, 'arrow');

  const { hints: other } = hints();
  other.due('arrow');
  other.due('clear');
  assert.equal(other.step(FRAME_MS, false)?.id, 'clear');
});

test('the hint about the strengths of the parts says how to open a list with a free mouse, a kept one and on touch (#606, decision 36)', () => {
  const words = (input: HintInput): string => hintPlain(hintText('parts', input));
  assert.equal(words('mouseFree'), 'Each part has its own strengths. Click a slot at the bottom left and read the text below each part.');
  assert.equal(words('touch'), 'Each part has its own strengths. Tap a slot at the bottom left and read the text below each part.');
  assert.equal(words('mouseKept'), 'Each part has its own strengths. Press 1, 2 or 3 and read the text below each part.');
  assert.deepEqual(hintText('parts', 'mouseKept').line, [
    'Each part has its own strengths. Press ',
    { key: '1' },
    ', ',
    { key: '2' },
    ' or ',
    { key: '3' },
    ' and read the text below each part.',
  ]);
});

test('a hint has a line for each mouse setting only where its words differ', () => {
  for (const id of HINT_IDS) {
    assert.equal(mouseMatters(id), hintPlain(hintText(id, 'mouseFree')) !== hintPlain(hintText(id, 'mouseKept')), id);
  }
});

test('a player can choose once they own two parts of one kind', () => {
  assert.equal(choosesParts(defaultUnlocks()), false, 'one of each kind');
  for (const part of ['rockets', 'burst', 'round'] as const) {
    assert.equal(choosesParts(new Map([...defaultUnlocks(), [part, 0]])), true, part);
  }
});

test('the hint about the strengths comes 20 s after the callout is gone, even if it came due first', () => {
  const { hints: h } = hints();
  const step = (ms: number, blocked = false): HintId | undefined => {
    h.due('parts');

    return h.step(ms, blocked)?.id;
  };
  assert.equal(step(FRAME_MS, true), undefined, 'news shows');
  h.due('newWeapon', 'Rockets');
  assert.equal(step(FRAME_MS), 'newWeapon');
  h.done('newWeapon');
  assert.equal(step(HINT_GAP_MS - FRAME_MS), undefined);
  assert.equal(step(FRAME_MS), 'parts');
});

test('opening a list ends the hint about the strengths only while it shows (#606, decision 36)', () => {
  const { hints: h, saved } = hints();
  h.due('parts');
  h.doneIfShown('parts');
  assert.deepEqual(h.seen, [], 'a list opened before it uses nothing up');
  assert.equal(h.step(FRAME_MS, false)?.id, 'parts');
  h.due('parts');
  h.step(FRAME_MS, true);
  h.doneIfShown('parts');
  h.due('parts');
  assert.equal(h.step(FRAME_MS, false)?.id, 'parts', 'nor does one opened while news hides it');
  h.doneIfShown('parts');
  assert.equal(h.shown, undefined);
  h.due('parts');
  assert.equal(h.step(HINT_GAP_MS, false), undefined, 'it shows once');
  assert.deepEqual(saved()?.seen, ['parts']);
});

test('the hint about the strengths goes last, so one that helps only at its moment shows first (#606, decision 36)', () => {
  const { hints: h } = hints();
  const order: HintId[] = [];
  h.due('newWeapon', 'Rockets');
  // A second part at 0 s, a ship that needs help on screen from 8 s, saved at 50 s.
  for (let ms = 0; ms < 120_000; ms += FRAME_MS) {
    h.due('parts');
    if (ms >= 8_000 && ms < 50_000) {
      h.due('rescue');
    }
    if (ms === 50_000) {
      h.done('rescue');
    }
    const id = h.step(FRAME_MS, false)?.id;
    if (id !== undefined && id !== order.at(-1)) {
      order.push(id);
    }
  }
  assert.deepEqual(order, ['newWeapon', 'rescue', 'parts']);
});
