import assert from 'node:assert/strict';
import { test } from 'node:test';

import { introContent, lineText, pictureAsset, shareLink, shortIntro, type IntroContent } from './intro.ts';
import { hintPlain, hintText } from './hints.ts';
import { EVENT_COLOR, FIELD_COLOR, HELP_COLOR, MISSION_COLOR } from './tuning.ts';
import { STATIC, versioned } from '../net/static.ts';
import { pageImageUrls } from '../pageimages.ts';

const GOAL = 'Destroy the enemies around your home planet, together with your friends.';

/** Every word the screen shows, joined. */
function allText(content: IntroContent): string {
  return [
    lineText(content.premise),
    lineText(content.hint),
    ...content.controls.flatMap((c) => [c.title, ...c.rows.flatMap((r) => [...r.keys, r.text])]),
    ...content.howItWorks.flatMap((f) => [f.title, f.text]),
    content.friends,
  ].join('\n');
}

test('the short screen has only the goal, how to move, aim and fire, and where the rest is (#606, decision 1)', () => {
  const keys = shortIntro(false);
  assert.equal(lineText(keys.premise), GOAL);
  assert.deepEqual(
    keys.basics.map((r) => [r.keys.join(' '), r.text]),
    [
      ['W A S D', 'Move'],
      ['Mouse', 'Aim'],
      ['Hold left button', 'Fire'],
    ],
  );
  assert.equal(lineText(keys.more), 'F1 shows all the keys.');
  const thumbs = shortIntro(true);
  assert.equal(lineText(thumbs.premise), GOAL);
  assert.deepEqual(
    thumbs.basics.map((r) => [r.keys.join(' '), r.text]),
    [
      ['Left thumb', 'Move'],
      ['Right thumb', 'Aim and fire'],
    ],
  );
  assert.equal(lineText(thumbs.more), 'Help, top left, explains more.');
});

test('the long screen starts with the goal and the rings', () => {
  for (const touch of [false, true]) {
    assert.equal(lineText(introContent(touch).premise), `${GOAL} In each ring, destroy the Dreadnought to open the next ring.`);
  }
});

test('the keyboard variant names every key the game answers to, sorted by what you want to do, and no loadout (#606, decision 29)', () => {
  const { controls } = introContent(false);
  assert.deepEqual(
    controls.map((c) => c.title),
    ['Fly and fight', 'When your ship is down', 'Map and scores', 'Screens and mouse'],
  );
  const rows = controls.flatMap((c) => c.rows);
  const keys = rows.flatMap((r) => r.keys);
  for (const key of ['W', 'A', 'S', 'D', '1', '2', '3', 'M', 'Tab', 'C', 'H', 'J', 'O', 'F2', 'F1']) {
    assert.ok(keys.includes(key), `${key} is listed`);
  }
  assert.deepEqual(
    controls[1]?.rows.map((r) => r.keys.join(' ')),
    ['H', 'J', 'C'],
    'H, J and C together under one header',
  );
  const text = allText(introContent(false));
  assert.equal(text.match(/when your ship is down/gi)?.length, 1, 'said once, in the header');
  assert.doesNotMatch(text, /2 seconds/, 'you see the list when you press the key');
  assert.doesNotMatch(text, /\bL\b|loadout/i, 'the loadout screen and L are gone (#191)');
  assert.match(text, /slot/, 'the gauge slots can be clicked');
  assert.equal(rows.find((r) => r.keys.includes('F2'))?.text, 'Settings. There, W can also fly toward the mouse.', 'F2 opens the settings (#408), where W can fly toward the mouse');
  assert.match(rows.map((r) => `${r.keys.join(' ')}: ${r.text}`).join('\n'), /Click the game: Keep the mouse in the window\. Esc lets it go/, 'a click keeps the mouse in, and Esc lets it go (#408)');
  assert.doesNotMatch(text, /fullscreen/i, 'only the switch goes fullscreen (#408)');
  for (const row of rows) {
    assert.equal(row.style, row.keys.every((k) => /^([A-Z]|[0-9]|Tab|F[12])$/.test(k)) ? 'keys' : 'words', `${row.keys.join(' ')}: keycaps for keys, gold words for the mouse`);
  }
});

test('neither variant mentions orders, the order ring or Q (#325)', () => {
  for (const touch of [false, true]) {
    const content = introContent(touch);
    assert.doesNotMatch(allText(content), /\border/i);
    assert.ok(!content.controls.some((c) => c.rows.some((r) => r.keys.includes('Q') || r.keys.includes('Orders'))));
  }
});

test('the touch variant names the thumbs and buttons, Help among them, and no key (#606, decision 29)', () => {
  const content = introContent(true);
  assert.deepEqual(
    content.controls.map((c) => c.title),
    ['Fly and fight', 'When your ship is down', 'Map and screens'],
  );
  const keys = content.controls.flatMap((c) => c.rows.flatMap((r) => r.keys));
  assert.ok(keys.includes('Help'));
  assert.ok(keys.includes('Squadron'), 'a button switches squadrons while down (#45)');
  assert.ok(content.controls.every((c) => c.rows.every((r) => r.style === 'words')), 'no keycaps on touch');
  const text = allText(content);
  for (const key of ['WASD', 'F1', 'Esc', 'Tab', 'mouse']) {
    assert.ok(!text.includes(key), `${key} is not mentioned on touch`);
  }
  assert.doesNotMatch(text, /loadout/i);
});

test('the hint says how to open and close the screen on each device', () => {
  assert.match(lineText(introContent(false).hint), /F1.*Esc/);
  assert.match(lineText(introContent(true).hint), /Help.*Tap beside it/);
});

test('while the game loads behind it, the hint leaves out Esc and a tap beside it', () => {
  assert.equal(lineText(introContent(false, true).hint), 'F1 opens and closes this');
  assert.equal(lineText(introContent(true, true).hint), 'Help, top left, opens this again');
});

test('how it works says what the hints say, in eight facts (#606, decision 17)', () => {
  for (const touch of [false, true]) {
    const how = introContent(touch).howItWorks;
    assert.deepEqual(
      how.map((fact) => fact.title),
      ['Mission', 'Red arrow', 'Blue arrow', 'Force field', 'Parts', 'Shield', 'Friend down', 'Squadron'],
    );
    const text = how.map((fact) => fact.text).join('\n');
    for (const id of ['pickup', 'revive'] as const) {
      const hint = hintPlain(hintText(id, 'mouseFree'));
      assert.ok(text.includes(hint), `${id}: ${hint}`);
    }
    assert.match(text, /squadron/i, 'a player who never sees the squadron screen learns of squadrons here (decision 19)');
  }
});

test('the force field fact names both steps, as the hint does (#606, decision 33)', () => {
  const fact = introContent(false).howItWorks.find((f) => f.title === 'Force field');
  assert.equal(fact?.text, 'Clear 4 sectors of this ring. Then destroy the Dreadnought to open it.');
  assert.equal(hintPlain(hintText('forceField', 'mouseFree')).replace('the force field', 'it'), fact.text);
});

test('the mission and shield facts hold in every case: most enemies stay gone, and the first shield covers the front (#606, decision 34)', () => {
  const fact = (title: string) => introContent(false).howItWorks.find((f) => f.title === title)?.text;
  assert.equal(fact('Mission'), 'Destroy all enemies in the sector. Reward: a new part for everyone. Most destroyed enemies stay gone, so you can come back later.');
  assert.equal(fact('Shield'), 'Your first shield only protects the front of your ship. Aim at the enemy.');
});

test('the parts fact says that each part has its own strengths, and where to read them, as the hint does (#606, decision 36)', () => {
  for (const touch of [false, true]) {
    const text = introContent(touch).howItWorks.find((f) => f.title === 'Parts')?.text;
    assert.equal(text, "Fly over a part to take it. Your whole squadron gets it. Each part has its own strengths: read them in its slot's list.");
  }
});

test('the fire rows say what the gun hint says, on keys and touch (#606, decision 30)', () => {
  for (const [touch, input, label] of [
    [false, 'mouseFree', 'Hold left button'],
    [true, 'touch', 'Right half'],
  ] as const) {
    const fire = introContent(touch).controls.flatMap((c) => c.rows).find((r) => r.keys.includes(label));
    const hint = hintPlain(hintText('gun', input));
    assert.ok(fire?.text.includes(hint), `${label}: ${fire?.text ?? 'missing'} should contain ${hint}`);
  }
});

test('each fact has a picture as the game draws it: the arrows and the field in their colors, the rest from sprites decoded at boot (#606, decision 29)', () => {
  const pictures = introContent(false).howItWorks.map((fact) => fact.picture);
  const hex = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;
  assert.deepEqual(pictures.slice(0, 4), [
    { kind: 'arrow', color: hex(MISSION_COLOR) },
    { kind: 'arrow', color: hex(EVENT_COLOR) },
    { kind: 'arrow', color: hex(HELP_COLOR) },
    { kind: 'field', color: hex(FIELD_COLOR) },
  ]);
  const decoded = pageImageUrls();
  const assets = pictures.map(pictureAsset).filter((asset) => asset !== undefined);
  assert.equal(assets.length, 4);
  for (const asset of assets) {
    assert.ok(decoded.includes(versioned(`${STATIC}assets/${asset}`)), `${asset} is decoded at boot (#465)`);
  }
  assert.deepEqual(
    pictures.filter((p) => p.kind === 'hull').map((p) => p.down),
    [true, false],
    'the downed friend is gray, as on its card',
  );
});

test('every header, label and line starts with a capital letter, as a sentence does, and keys are written as the keyboard writes them (#606, decisions 29 and 31)', () => {
  const startsLikeASentence = /^[A-Z0-9]/;
  for (const touch of [false, true]) {
    const content = introContent(touch);
    const short = shortIntro(touch);
    const words = [
      ...content.controls.flatMap((c) => [c.title, ...c.rows.flatMap((r) => [...r.keys, r.text])]),
      ...content.howItWorks.flatMap((f) => [f.title, f.text]),
      ...short.basics.flatMap((r) => [...r.keys, r.text]),
      lineText(short.more),
      ...lineText(content.hint).split(' · '),
      content.friends,
    ];
    for (const text of words) {
      assert.match(text, startsLikeASentence, text);
    }
    for (const title of content.controls.map((c) => c.title)) {
      assert.match(title, /^[A-Z][a-z ]*$/, `${title}: the page's style puts it in capitals`);
    }
  }
  assert.ok(introContent(false).controls.some((c) => c.rows.some((r) => r.keys.includes('Tab'))), 'Tab, as the key says');
});

test('the shared link is the page without its query', () => {
  assert.equal(shareLink(new URL('https://voidmarch.example/?touch=1&wire=json#top')), 'https://voidmarch.example/');
  assert.equal(shareLink(new URL('http://localhost:8080/play?touch=1')), 'http://localhost:8080/play');
});
