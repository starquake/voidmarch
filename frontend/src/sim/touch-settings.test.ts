import assert from 'node:assert/strict';
import { test } from 'node:test';

import { touchButtons, touchUnit, type ButtonRect, type TouchScreen } from './touch.ts';
import { TOUCH_BUTTON_GAP_PX } from './tuning.ts';

// The labels' widths in CSS pixels at full size, as chromium and firefox draw them in Exo 2 at 13 px.
const SETTINGS_LABEL_PX = 49;
const HELP_LABEL_PX = 27;

const screen: TouchScreen = {
  width: 1180,
  height: 820,
  dpr: 1,
  down: false,
  canRespawn: false,
  beside: undefined,
  charges: 0,
  squadron: false,
  fullscreen: false,
};

const corner = (s: TouchScreen): ButtonRect[] => touchButtons(s).filter((b) => ['settings', 'help', 'fullscreen'].includes(b.button));

test('Settings has as much space beside its label as Help has (#510)', () => {
  const [settings, help] = corner(screen);
  assert.ok(settings && help);
  assert.equal(settings.button, 'settings');
  assert.equal(help.button, 'help');
  const space = (b: ButtonRect, label: number): number => (b.width - label) / 2;
  assert.ok(space(settings, SETTINGS_LABEL_PX) >= space(help, HELP_LABEL_PX), `${String(space(settings, SETTINGS_LABEL_PX))} px beside Settings`);
});

test('the top left buttons do not cover each other or reach the screen middle on the smallest phones (#510)', () => {
  const phones: { name: string; s: TouchScreen }[] = [
    { name: 'a 568x320 phone', s: { ...screen, width: 1136, height: 640, dpr: 2 } },
    { name: 'a 667x375 phone', s: { ...screen, width: 1334, height: 750, dpr: 2 } },
    { name: 'an 844x390 phone with a notch', s: { ...screen, width: 2532, height: 1170, dpr: 3, insetLeft: 141 } },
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
