import assert from 'node:assert/strict';
import { test } from 'node:test';

import { introContent, lineText, shareLink, type IntroContent } from './intro.ts';

const PREMISE =
  "The Kla'ed, Nairan and Nautolan fleets hold the sectors around your home planet. Clear them ring by ring with your friends. Rescue derelict ships, and bring down each ring's Dreadnought to open the next. Win the season together.";

/** Every word the screen shows, joined. */
function allText(content: IntroContent): string {
  return [
    lineText(content.premise),
    lineText(content.hint),
    ...content.controls.flatMap((c) => [c.title, ...c.rows.flatMap((r) => [...r.keys, r.text]), c.note ?? '']),
    ...content.sectors.map(lineText),
    ...content.extras.map(lineText),
    content.friends,
  ].join('\n');
}

test('the premise is decision 3 without companions (#433), with the three factions marked', () => {
  for (const touch of [false, true]) {
    const { premise } = introContent(touch);
    assert.equal(lineText(premise), PREMISE);
    assert.deepEqual(
      premise.filter((s) => s.mark === 'gold').map((s) => s.text),
      ["Kla'ed", 'Nairan', 'Nautolan'],
    );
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
  assert.match(controls[0].rows.find((r) => r.keys.includes('1'))?.text ?? '', /tap.*2 s/, 'a tap of 1, 2 or 3 shows the list for 2 s (#259)');
  const text = allText(introContent(false));
  assert.doesNotMatch(text, /\bL\b|loadout/i, 'the loadout screen and L are gone (#191)');
  assert.match(text, /slot/, 'the gauge slots can be clicked');
  assert.equal(controls[0].rows.find((r) => r.keys.includes('F2'))?.text, 'settings', 'F2 opens the settings (#408)');
  assert.match(controls[1].rows.map((r) => `${r.keys.join(' ')}: ${r.text}`).join('\n'), /click the game: keep the mouse in; Esc lets it go/, 'a click keeps the mouse in, and Esc lets it go (#408)');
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
  assert.match(lineText(introContent(true).hint), /Help.*tap beside it/);
});

test('while the game loads behind it, the hint leaves out Esc and a tap beside it', () => {
  assert.equal(lineText(introContent(false, true).hint), 'F1 opens and closes this');
  assert.equal(lineText(introContent(true, true).hint), 'Help, top left, opens this again');
});

test('the sectors and the five extras each get a line', () => {
  for (const touch of [false, true]) {
    const { sectors, extras } = introContent(touch);
    assert.equal(sectors.length, 4);
    assert.match(lineText(sectors[0] ?? []), /37 hexagonal sectors/);
    assert.deepEqual(
      extras.map((line) => line[0]?.text),
      ['Derelicts', 'Parts', 'Going down:', 'Squadrons', 'The season'],
    );
  }
});

test("the going-down line says what the gauge's REJOIN counts (#525)", () => {
  for (const touch of [false, true]) {
    const down = introContent(touch).extras.find((line) => line[0]?.text === 'Going down:') ?? [];
    assert.match(lineText(down), /beside a squadmate for a respawn charge\. A rescue earns one, up to three\. REJOIN, bottom left, counts them\./);
  }
});

test('the going-down line says a part drops, and how long there is to fetch it (#413)', () => {
  for (const touch of [false, true]) {
    const down = introContent(touch).extras.find((line) => line[0]?.text === 'Going down:') ?? [];
    assert.match(lineText(down), / If a part on your ship has a raised tier, one drops and goes down a tier: you or a squadmate have 1 minute to fetch it back\.$/);
  }
});

test('the shared link is the page without its query', () => {
  assert.equal(shareLink(new URL('https://voidmarch.example/?touch=1&wire=json#top')), 'https://voidmarch.example/');
  assert.equal(shareLink(new URL('http://localhost:8080/play?touch=1')), 'http://localhost:8080/play');
});
