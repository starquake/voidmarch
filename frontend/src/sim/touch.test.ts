import assert from 'node:assert/strict';
import { test } from 'node:test';

import { TouchControls, buttonAt, mouseButtons, touchButtons, touchLayout, touchMode, touchUnit, type ButtonRect, type TouchScreen } from './touch.ts';
import { TOUCH_BUTTON_GAP_PX, TOUCH_BUTTON_WIDTH_PX, TOUCH_DEAD_ZONE, TOUCH_MIN_SCALE, TOUCH_STICK_RADIUS_PX } from './tuning.ts';

const screen: TouchScreen = {
  width: 1000,
  height: 800,
  dpr: 1,
  down: false,
  canRespawn: false,
  beside: undefined,
  charges: 1,
  squadron: false,
  fullscreen: undefined,
};

test('the left half moves, the right half aims and fires, and each stick takes one touch', () => {
  const t = new TouchControls();
  assert.equal(t.start(1, 100, 600, 1000, [], false, 1), 'move');
  assert.equal(t.start(2, 800, 600, 1000, [], false, 1), 'aim');
  assert.equal(t.start(3, 150, 600, 1000, [], false, 1), undefined, 'a second thumb on the move half');
  t.moveTo(1, 100 + TOUCH_STICK_RADIUS_PX * 2, 600);
  assert.deepEqual(t.stick('move'), { x: 1, y: 0 }, 'capped at full deflection');
  assert.equal(t.firing, false, 'the aim stick still rests');
  t.moveTo(2, 800, 600 - TOUCH_STICK_RADIUS_PX / 2);
  assert.deepEqual(t.aim(), { x: 0, y: -1 });
  assert.equal(t.firing, true);
  assert.equal(t.end(2), 'aim');
  assert.equal(t.firing, false, 'letting go stops firing');
  t.clear();
  assert.deepEqual(t.stick('move'), { x: 0, y: 0 });
});

test('a small push inside the dead zone does nothing', () => {
  const t = new TouchControls();
  t.start(1, 800, 600, 1000, [], false, 2);
  t.moveTo(1, 800 + TOUCH_STICK_RADIUS_PX * 2 * TOUCH_DEAD_ZONE * 0.9, 600);
  assert.deepEqual(t.stick('aim'), { x: 0, y: 0 });
  assert.equal(t.aim(), undefined);
  const [drawn] = t.sticks();
  assert.equal(drawn?.firing, false);
});

test('a knob is drawn within its stick reach', () => {
  const t = new TouchControls();
  t.start(1, 100, 100, 1000, [], false, 1);
  t.moveTo(1, 100 + TOUCH_STICK_RADIUS_PX * 3, 100);
  assert.deepEqual(t.sticks()[0]?.knob, { x: 100 + TOUCH_STICK_RADIUS_PX, y: 100 });
});

/** The buttons for playing, without the top-left Settings, Help and fullscreen switch. */
const play = (s: TouchScreen): ButtonRect[] => touchButtons(s).filter((b) => !['settings', 'help', 'fullscreen'].includes(b.button));

test('buttons and the minimap take their touches before the sticks', () => {
  const buttons = touchButtons(screen);
  assert.deepEqual(
    buttons.map((b) => b.button),
    ['settings', 'help'],
  );
  const settings = buttons[0];
  assert.ok(settings);
  const t = new TouchControls();
  assert.equal(t.start(1, settings.x + 5, settings.y + 5, 1000, buttons, false, 1), 'settings');
  t.moveTo(1, 500, 500);
  assert.equal(t.held('settings'), true);
  assert.equal(t.start(2, 900, 20, 1000, buttons, true, 1), 'map');
  assert.equal(buttonAt(buttons, 0, 0), undefined);
  assert.equal(t.held('aim'), false);
});

test('while down, only the respawns show, outside a squadron', () => {
  assert.deepEqual(play(screen), [], 'none while up');
  assert.deepEqual(play({ ...screen, down: true }), [], 'not yet allowed to respawn');
  const respawns = play({ ...screen, down: true, canRespawn: true, beside: 'Mira' });
  assert.deepEqual(
    respawns.map((b) => b.label),
    ['Respawn at home', 'Respawn beside Mira\n1 left'],
  );
  const [home, beside] = respawns;
  assert.ok(home && beside);
  assert.equal(home.x + home.width / 2 + (beside.x + beside.width / 2), 1000, 'centered as a pair');
  assert.equal(play({ ...screen, down: true, canRespawn: true }).length, 1);
});

test('without a respawn charge, the button beside a squadmate is gray and says how to earn one (#433)', () => {
  const down: TouchScreen = { ...screen, down: true, canRespawn: true, beside: 'Mira' };
  const charged = play({ ...down, charges: 3 }).find((b) => b.button === 'respawnBeside');
  assert.deepEqual([charged?.label, charged?.dim], ['Respawn beside Mira\n3 left', undefined]);
  const none = play({ ...down, charges: 0 }).find((b) => b.button === 'respawnBeside');
  assert.deepEqual([none?.label, none?.dim], ['Respawn beside Mira\nrescue a derelict first', true]);
});

test('while down in a squadron, a Squadron button sits beside the respawns, or alone before them (#45)', () => {
  assert.deepEqual(
    play({ ...screen, squadron: true }).map((b) => b.button),
    [],
    'only while down',
  );
  const waiting = play({ ...screen, down: true, squadron: true });
  assert.deepEqual(
    waiting.map((b) => [b.button, b.label]),
    [['squadron', 'Squadron']],
  );
  const [alone] = waiting;
  assert.ok(alone);
  assert.equal(alone.x + alone.width / 2, 500, 'centered');

  const row = play({ ...screen, down: true, canRespawn: true, beside: 'Mira', squadron: true });
  assert.deepEqual(
    row.map((b) => b.button),
    ['respawnHome', 'respawnBeside', 'squadron'],
  );
  const [home, , squadron] = row;
  assert.ok(home && squadron);
  assert.equal(home.x + (squadron.x + squadron.width), 1000, 'centered as a row');
  assert.ok(row.every((b) => b.y === home.y && b.height === home.height), 'in one row');
  assert.equal(squadron.width, TOUCH_BUTTON_WIDTH_PX, 'as wide as a small button');
});

test('touch shows on a touch screen without a mouse, or when the page asks', () => {
  const tablet = (q: string): boolean => q === '(pointer: coarse)';
  const laptop = (q: string): boolean => q === '(pointer: coarse)' || q === '(any-pointer: fine)';
  assert.equal(touchMode(tablet, ''), true);
  assert.equal(touchMode(laptop, ''), false, 'a touchscreen laptop keeps its mouse');
  assert.equal(touchMode(() => false, '?touch=1'), true);
  assert.equal(touchMode(tablet, '?wire=json&touch=0'), false);
});

test('on a short screen the touch UI shrinks, down to a floor', () => {
  assert.equal(touchUnit(1640, 2), 2, 'an iPad at full size');
  assert.equal(touchUnit(1170, 3), 3 * TOUCH_MIN_SCALE, 'a phone in landscape: 390 CSS pixels tall');
  assert.equal(touchUnit(560, 1), 0.8);
  const phone = touchButtons({ ...screen, width: 2532, height: 1170, dpr: 3 });
  const tablet = touchButtons({ ...screen, width: 2360, height: 1640, dpr: 2 });
  assert.ok((phone[0]?.height ?? 0) / 3 < (tablet[0]?.height ?? 0) / 2, 'smaller buttons, in CSS pixels');
});

test('a touch that starts on the minimap and moves aims instead of opening the map', () => {
  const t = new TouchControls();
  assert.equal(t.start(1, 900, 100, 1000, [], true, 1), 'map');
  t.moveTo(1, 902, 101);
  assert.equal(t.held('map'), true, 'a tap still opens the map');
  t.moveTo(1, 900 + TOUCH_STICK_RADIUS_PX, 100);
  assert.deepEqual(t.aim(), { x: 1, y: 0 });
  assert.equal(t.end(1), 'aim');
});

test('the buttons keep clear of a notch', () => {
  const plain = touchButtons({ ...screen, fullscreen: false });
  const notched = touchButtons({ ...screen, fullscreen: false, insetLeft: 40 });
  assert.equal((notched.at(-1)?.x ?? 0) - (plain.at(-1)?.x ?? 0), 40, 'the top-left buttons move in from the left');
});

test('Settings sits in the top left, with the fullscreen switch beside it where the browser can switch (#145)', () => {
  const fullscreen = (s: TouchScreen): ButtonRect | undefined => touchButtons(s).find((b) => b.button === 'fullscreen');
  assert.equal(buttonAt(touchButtons(screen), 30, 30)?.button, 'settings');
  assert.equal(fullscreen(screen), undefined, 'no switch where the browser cannot switch');
  const windowed = fullscreen({ ...screen, fullscreen: false });
  assert.equal(windowed?.label, 'Fullscreen');
  const settings = touchButtons(screen).find((b) => b.button === 'settings');
  assert.ok(settings);
  assert.ok(windowed);
  assert.ok(windowed.x > settings.x + settings.width, 'the switch is right of Settings');
  assert.equal(fullscreen({ ...screen, fullscreen: true })?.label, 'Windowed');
  assert.deepEqual(
    touchButtons({ ...screen, down: true, fullscreen: false }).slice(-3).map((b) => b.button),
    ['settings', 'help', 'fullscreen'],
    'all three also while down',
  );
});

test('Help sits between Settings and the fullscreen switch (#193)', () => {
  const buttons = touchButtons({ ...screen, fullscreen: false });
  const find = (button: string): ButtonRect | undefined => buttons.find((b) => b.button === button);
  const settings = find('settings');
  const help = find('help');
  const fullscreen = find('fullscreen');
  assert.ok(settings && help && fullscreen);
  assert.equal(help.label, 'Help');
  assert.equal(help.y, settings.y);
  assert.ok(help.x > settings.x + settings.width, 'Help is right of Settings');
  assert.ok(fullscreen.x > help.x + help.width, 'the switch is right of Help');
  assert.equal(buttonAt(buttons, help.x + 1, help.y + 1)?.button, 'help');
});

// The labels' widths in CSS pixels at full size, as chromium and firefox draw them in Exo 2 at 13 px.
const SETTINGS_LABEL_PX = 49;
const HELP_LABEL_PX = 27;

/** The top left buttons: Settings, Help and the fullscreen switch. */
const corner = (s: TouchScreen): ButtonRect[] => touchButtons(s).filter((b) => ['settings', 'help', 'fullscreen'].includes(b.button));

test('Settings has as much space beside its label as Help has (#510)', () => {
  const [settings, help] = corner(screen);
  assert.ok(settings && help);
  assert.equal(settings.button, 'settings');
  assert.equal(help.button, 'help');
  const space = (b: ButtonRect, label: number): number => (b.width - label) / 2;
  assert.ok(space(settings, SETTINGS_LABEL_PX) >= space(help, HELP_LABEL_PX) - 1e-9, `${String(space(settings, SETTINGS_LABEL_PX))} px beside Settings`);
});

test('the top left buttons do not cover each other or reach the screen middle on the smallest phones (#510)', () => {
  const phones: { name: string; s: TouchScreen }[] = [
    { name: 'a 568x320 phone', s: { ...screen, width: 1136, height: 640, dpr: 2, fullscreen: false } },
    { name: 'a 667x375 phone', s: { ...screen, width: 1334, height: 750, dpr: 2, fullscreen: false } },
    { name: 'an 844x390 phone with a notch', s: { ...screen, width: 2532, height: 1170, dpr: 3, fullscreen: false, insetLeft: 141 } },
  ];
  for (const { name, s } of phones) {
    const buttons = corner(s);
    assert.deepEqual(
      buttons.map((b) => b.button),
      ['settings', 'help', 'fullscreen'],
      name,
    );
    const gap = TOUCH_BUTTON_GAP_PX * touchUnit(s.height, s.dpr);
    buttons.slice(1).forEach((b, i) => {
      const before = buttons[i];
      assert.ok(before);
      assert.ok(b.x >= before.x + before.width + gap - 1e-9, `${name}: ${b.button} starts after ${before.button}`);
    });
    const last = buttons.at(-1);
    assert.ok(last);
    assert.ok(last.x + last.width < s.width / 2, `${name}: the row ends in the left half`);
  }
});

test('with a mouse, only the fullscreen switch shows, in the top left where touch has Settings (#408)', () => {
  const settings = touchButtons(screen).find((b) => b.button === 'settings');
  const corner = mouseButtons({ ...screen, fullscreen: false });
  assert.deepEqual(corner.map((b) => `${b.button}: ${b.label}`), ['fullscreen: Fullscreen']);
  assert.equal(corner[0]?.x, settings?.x);
  assert.equal(corner[0]?.y, settings?.y);
  assert.equal(buttonAt(corner, (corner[0]?.x ?? 0) + 5, (corner[0]?.y ?? 0) + 5)?.button, 'fullscreen');
  assert.equal(mouseButtons({ ...screen, fullscreen: true })[0]?.label, 'Windowed');
  assert.deepEqual(mouseButtons(screen), [], 'nothing where the browser cannot switch');
  assert.equal((mouseButtons({ ...screen, fullscreen: false, insetLeft: 40 })[0]?.x ?? 0) - (corner[0]?.x ?? 0), 40, 'it keeps clear of a notch');
  assert.equal((mouseButtons({ ...screen, fullscreen: false, insetTop: 9 })[0]?.y ?? 0) - (corner[0]?.y ?? 0), 9, 'and moves down onto a curved glass (#600)');
  const lowered = touchButtons({ ...screen, fullscreen: false, insetTop: 9 }).filter((b) => ['settings', 'help', 'fullscreen'].includes(b.button));
  assert.deepEqual(lowered.map((b) => b.y - (corner[0]?.y ?? 0)), [9, 9, 9], 'as the whole top row does on touch');
});

test("the page learns where the touch buttons sit, in CSS pixels, so its boxes can keep clear of them (#549)", () => {
  for (const [height, dpr] of [
    [390, 1],
    [1170, 3],
    [820, 2],
  ] as const) {
    const down = touchButtons({ ...screen, width: 2000, height, dpr, down: true, canRespawn: true });
    const settings = down.find((b) => b.button === 'settings');
    const respawn = down.find((b) => b.button === 'respawnHome');
    if (settings === undefined || respawn === undefined) {
      throw new Error('no Settings or respawn button');
    }
    const layout = touchLayout(height, dpr);
    const near = (got: number, want: number, what: string): void => {
      assert.ok(Math.abs(got - want) < 1e-9, `${what} at ${String(height)}: ${String(got)}, want ${String(want)}`);
    };
    near(layout.edge, settings.x / dpr, 'the left edge');
    near(layout.topRowBottom, (settings.y + settings.height) / dpr, "the top row's bottom");
    near(layout.respawnTop, respawn.y / dpr, "the respawn row's top");
  }
});
