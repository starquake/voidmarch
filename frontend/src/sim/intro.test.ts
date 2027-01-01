import assert from 'node:assert/strict';
import { test } from 'node:test';

import { introContent, lineText, shareLink, shortIntro, type IntroContent } from './intro.ts';
import { hintPlain, hintText } from './hints.ts';

const GOAL = 'Destroy the enemies around your home planet, together with your friends.';

/** Every word the screen shows, joined. */
function allText(content: IntroContent): string {
  return [
    lineText(content.premise),
    lineText(content.hint),
    ...content.controls.flatMap((c) => [c.title, ...c.rows.flatMap((r) => [...r.keys, r.text]), c.note ?? '']),
    ...content.howItWorks.map(lineText),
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

test('the keyboard variant names every key the game answers to, and no loadout', () => {
  const { controls } = introContent(false);
  assert.deepEqual(
    controls.map((c) => c.title),
    ['Keyboard', 'Mouse'],
  );
  const keys = controls[0].rows.flatMap((r) => r.keys);
  for (const key of ['W', 'A', 'S', 'D', '1', '2', '3', 'M', 'Tab', 'C', 'H', 'J', 'O', 'F2', 'F1']) {
    assert.ok(keys.includes(key), `${key} is listed`);
  }
  assert.match(controls[0].rows.find((r) => r.keys.includes('1'))?.text ?? '', /Tap.*2 seconds/, 'a tap of 1, 2 or 3 shows the list for 2 seconds (#259)');
  const text = allText(introContent(false));
  assert.doesNotMatch(text, /\bL\b|loadout/i, 'the loadout screen and L are gone (#191)');
  assert.match(text, /slot/, 'the gauge slots can be clicked');
  assert.equal(controls[0].rows.find((r) => r.keys.includes('F2'))?.text, 'Settings', 'F2 opens the settings (#408)');
  assert.match(controls[1].rows.map((r) => `${r.keys.join(' ')}: ${r.text}`).join('\n'), /Click the game: Keep the mouse in the window\. Esc lets it go/, 'a click keeps the mouse in, and Esc lets it go (#408)');
  assert.doesNotMatch(text, /fullscreen/i, 'only the switch goes fullscreen (#408)');
});

test('neither variant mentions orders, the order ring or Q (#325)', () => {
  for (const touch of [false, true]) {
    const content = introContent(touch);
    assert.doesNotMatch(allText(content), /\border/i);
    assert.ok(!content.controls.some((c) => c.rows.some((r) => r.keys.includes('Q') || r.keys.includes('Orders'))));
  }
});

test('the touch variant names the thumbs and buttons, Help among them, and no key', () => {
  const content = introContent(true);
  assert.deepEqual(
    content.controls.map((c) => c.title),
    ['Thumbs', 'Buttons'],
  );
  assert.ok(content.controls[1].rows.some((r) => r.keys.includes('Help')));
  assert.ok(content.controls[1].rows.some((r) => r.keys.includes('Squadron')), 'a button switches squadrons while down (#45)');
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

test('how it works says what the hints say, in eight lines (#606, decision 17)', () => {
  for (const touch of [false, true]) {
    const how = introContent(touch).howItWorks;
    assert.deepEqual(
      how.map((line) => line[0]?.text),
      ['Mission:', 'Red arrow:', 'Blue arrow:', 'Force field:', 'Parts:', 'Shield:', 'Friend down:', 'Squadron:'],
    );
    const text = how.map(lineText).join('\n');
    for (const id of ['pickup', 'revive'] as const) {
      const hint = hintPlain(hintText(id, 'mouseFree'));
      assert.ok(text.includes(hint), `${id}: ${hint}`);
    }
    assert.match(text, /squadron/i, 'a player who never sees the squadron screen learns of squadrons here (decision 19)');
  }
});

test('every header, label and line starts with a capital letter, as a sentence does, and keys are written as the keyboard writes them (#606, decision 29)', () => {
  const startsLikeASentence = /^[A-Z0-9]/;
  for (const touch of [false, true]) {
    const content = introContent(touch);
    const short = shortIntro(touch);
    const words = [
      ...content.controls.flatMap((c) => [c.title, ...c.rows.flatMap((r) => [...r.keys, r.text]), ...(c.note === undefined ? [] : [c.note])]),
      ...content.howItWorks.map(lineText),
      ...short.basics.flatMap((r) => [...r.keys, r.text]),
      lineText(short.more),
      ...lineText(content.hint).split(' · '),
      content.friends,
    ];
    for (const text of words) {
      assert.match(text, startsLikeASentence, text);
    }
    for (const title of content.controls.map((c) => c.title)) {
      assert.match(title, /^[A-Z][a-z ]*$/, `${title}: sentence case`);
    }
  }
  assert.ok(introContent(false).controls[0].rows.some((r) => r.keys.includes('Tab')), 'Tab, as the key says');
});

test('the shared link is the page without its query', () => {
  assert.equal(shareLink(new URL('https://voidmarch.example/?touch=1&wire=json#top')), 'https://voidmarch.example/');
  assert.equal(shareLink(new URL('http://localhost:8080/play?touch=1')), 'http://localhost:8080/play');
});
