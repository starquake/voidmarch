import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  connectionToast,
  downPanelHint,
  downPanelText,
  hullPips,
  keyHint,
  noticeAt,
  panelRows,
  rejoinPips,
  shieldPips,
  startNotice,
  type DownPanelState,
  type PanelState,
} from './hud.ts';
import { NOTICE_MS } from './tuning.ts';
import { MAX_DAMAGE, MAX_RESPAWN_CHARGES } from './rules.gen.ts';

test('the hull has a pip per hit the ship can still take', () => {
  assert.deepEqual(hullPips(0), { on: MAX_DAMAGE, of: MAX_DAMAGE });
  assert.deepEqual(hullPips(1), { on: MAX_DAMAGE - 1, of: MAX_DAMAGE });
  assert.deepEqual(hullPips(MAX_DAMAGE), { on: 0, of: MAX_DAMAGE });
  assert.deepEqual(hullPips(MAX_DAMAGE + 2), { on: 0, of: MAX_DAMAGE });
});

test('the shield has a pip per whole charge, out of its strength', () => {
  assert.deepEqual(shieldPips(2.7, 3), { on: 2, of: 3 });
  assert.deepEqual(shieldPips(3, 3), { on: 3, of: 3 });
  assert.deepEqual(shieldPips(-1, 2), { on: 0, of: 2 });
  assert.deepEqual(shieldPips(9, 2), { on: 2, of: 2 });
});

test('REJOIN has a block per respawn charge, filled for each one held, only while online (#525)', () => {
  assert.equal(MAX_RESPAWN_CHARGES, 3);
  assert.deepEqual(rejoinPips(0, true), { on: 0, of: 3 });
  assert.deepEqual(rejoinPips(2, true), { on: 2, of: 3 });
  assert.deepEqual(rejoinPips(3, true), { on: 3, of: 3 });
  assert.deepEqual(rejoinPips(5, true), { on: 3, of: 3 }, 'never more than the most a player holds');
  assert.deepEqual(rejoinPips(-1, true), { on: 0, of: 3 });
  assert.equal(rejoinPips(2, false), undefined, 'offline there are no charges');
});

const FULL: PanelState = {
  squadron: 'Alpha',
  sector: { name: 'D4', state: 'home' },
  mission: 'C3',
  attack: 'E4',
  event: 'E4 under attack · 6:34',
};

test('the panel labels every row, and the Squadron row only names the squadron, since the cards name its players (#526)', () => {
  assert.deepEqual(
    panelRows(FULL).map((r) => `${r.label}: ${r.value}${r.alert ? ' (alert)' : ''}`),
    [
      'Squadron: Alpha',
      "You're in: D4, the home sector",
      'Mission: Clear sector C3',
      'Alert: E4 under attack · 6:34 (alert)',
    ],
  );
});

test('the panel leaves out what is not there, and words the rest to fit', () => {
  const alone = panelRows({
    squadron: 'Beta',
    sector: { name: 'E3', state: 'hostile' },
    mission: '',
    attack: undefined,
    event: '',
  });
  assert.deepEqual(
    alone.map((r) => `${r.label}: ${r.value}`),
    ['Squadron: Beta', "You're in: E3, hostile"],
  );
  assert.deepEqual(
    panelRows({ squadron: undefined, sector: { name: 'D1', state: 'unknown' }, mission: undefined, attack: undefined, event: '' }).map((r) => r.value),
    ['D1'],
  );
  assert.deepEqual(panelRows({ squadron: undefined, sector: undefined, mission: undefined, attack: undefined, event: '' }), []);
});

test('a mission to the sector under attack says to defend it (#409)', () => {
  assert.deepEqual(
    panelRows({ ...FULL, mission: 'E4' }).find((r) => r.label === 'Mission')?.value,
    'Defend sector E4',
  );
  assert.deepEqual(panelRows({ ...FULL, mission: 'E4', attack: undefined }).find((r) => r.label === 'Mission')?.value, 'Clear sector E4');
});

test('the connection toasts only while it is not online', () => {
  assert.equal(connectionToast('online'), undefined);
  assert.equal(connectionToast(undefined), 'Playing alone');
  assert.equal(connectionToast('offline'), 'Offline, reconnecting');
  assert.equal(connectionToast('full'), 'The frontier is full, try again soon');
  assert.equal(connectionToast('connecting'), 'Connecting');
  assert.equal(connectionToast('elsewhere'), 'Playing in another tab');
});

test('a notice shows for NOTICE_MS, then its toast fades (#91)', () => {
  const notice = startNotice('Mira rescued a ship', 1000);
  assert.equal(noticeAt(notice, 1000), 'Mira rescued a ship');
  assert.equal(noticeAt(notice, 1000 + NOTICE_MS - 1), 'Mira rescued a ship');
  assert.equal(noticeAt(notice, 1000 + NOTICE_MS), undefined);
  assert.equal(noticeAt(undefined, 1000), undefined);
  const longer = startNotice({ text: 'Mira rescued a ship', ms: NOTICE_MS + 500 }, 1000);
  assert.equal(noticeAt(longer, 1000 + NOTICE_MS + 499), 'Mira rescued a ship');
  assert.equal(noticeAt(longer, 1000 + NOTICE_MS + 500), undefined);
});

test('the down panel counts down, then lists H, J beside a squadmate, and C beside them in a squadron (#47, #45)', () => {
  const down: DownPanelState = { canRespawn: false, wait: 2.2, beside: undefined, charges: 2, touch: false, squadron: false };
  assert.equal(downPanelText(down), "You're down\n\nrespawn in 3 s\nor wait: a friend next to you brings you back");
  assert.equal(
    downPanelText({ ...down, squadron: true }),
    "You're down\n\nrespawn in 3 s      [C] switch squadron\nor wait: a friend next to you brings you back",
    'C before respawning is allowed too',
  );
  assert.equal(
    downPanelText({ ...down, canRespawn: true, beside: 'Mira', squadron: true }),
    "You're down\n\n[H] respawn at home      [J] respawn beside Mira (2 left)      [C] switch squadron\nor wait: a friend next to you brings you back",
  );
  assert.equal(downPanelText({ ...down, canRespawn: true }).split('\n')[2], '[H] respawn at home');
  assert.equal(downPanelText({ ...down, canRespawn: true, squadron: true }).split('\n')[2], '[H] respawn at home      [C] switch squadron');
});

test('on touch the down panel points at the buttons, and leaves C to the Squadron button', () => {
  const touch: DownPanelState = { canRespawn: true, wait: 0, beside: 'Mira', charges: 0, touch: true, squadron: true };
  assert.equal(downPanelText(touch), "You're down\n\nrespawn with a button above\nor wait: a friend next to you brings you back");
  assert.equal(downPanelHint(touch), undefined, 'the button says it');
});

test('J needs a respawn charge: without one it leaves the line, and a gray line under the panel says how to earn one (#433)', () => {
  const down: DownPanelState = { canRespawn: true, wait: 0, beside: 'Mira', charges: 1, touch: false, squadron: false };
  assert.equal(downPanelText(down).split('\n')[2], '[H] respawn at home      [J] respawn beside Mira (1 left)');
  assert.equal(downPanelHint(down), undefined);

  const none = { ...down, charges: 0 };
  assert.equal(
    downPanelText(none),
    "You're down\n[H] respawn at home\nor wait: a friend next to you brings you back",
    'the gray line takes the blank line\'s place, so the panel and line are as tall as the panel was',
  );
  assert.equal(downPanelHint(none), '[J] respawn beside Mira: save a ship first');
  assert.equal(downPanelHint({ ...none, beside: undefined }), undefined, 'no squadmate up, no J');
  assert.equal(downPanelHint({ ...none, canRespawn: false }), undefined, 'not before H');
});

test("the corner names the browser's own key for fullscreen on the player's system (#675)", () => {
  const mac = 'F1 help · F2 settings · Ctrl+Cmd+F fullscreen';
  for (const userAgent of [
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:146.0) Gecko/20100101 Firefox/146.0',
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15',
  ]) {
    assert.equal(keyHint(userAgent), mac, userAgent);
  }
  const others = 'F1 help · F2 settings · F11 fullscreen';
  for (const userAgent of [
    'Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0',
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
  ]) {
    assert.equal(keyHint(userAgent), others, userAgent);
  }
});
