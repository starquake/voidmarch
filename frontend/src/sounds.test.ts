import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { CHARGE_SOUNDS, ENEMY_EXPLOSION_SOUND, ENEMY_SHOT_SOUND, ENGINE_LOOPS, EXPIRE_SOUNDS, MUSIC, PART_SWITCH_SOUND, SHIELD_SOUND, SHOT_SOUNDS, TELEPORT_SOUND, effectFiles, musicFiles, playableUrl } from './sounds.ts';

const STATIC_DIR = path.join(import.meta.dirname, '../../internal/web/static');

test('every sound file exists in both formats', () => {
  for (const sound of [...effectFiles(), ...musicFiles()]) {
    assert.equal(sound.urls.length, 2, sound.key);
    for (const url of sound.urls) {
      assert.ok(existsSync(path.join(STATIC_DIR, url.replace(/^\/static\//, ''))), `${sound.key}: ${url}`);
    }
  }
});

test('every sound effect file on disk is loaded', () => {
  const loaded = new Set(effectFiles().flatMap((s) => s.urls.map((url) => url.replace(/^\/static\//, ''))));
  for (const file of readdirSync(path.join(STATIC_DIR, 'audio/sfx'))) {
    assert.ok(loaded.has(`audio/sfx/${file}`), file);
  }
});

test('every sound the game plays is loaded', () => {
  const loaded = new Set([...effectFiles(), ...musicFiles()].map((s) => s.key));
  const used = [
    ...Object.values(SHOT_SOUNDS).flat(),
    ...Object.values(EXPIRE_SOUNDS),
    ...Object.values(CHARGE_SOUNDS),
    ...Object.values(ENGINE_LOOPS),
    SHIELD_SOUND,
    ENEMY_EXPLOSION_SOUND,
    ENEMY_SHOT_SOUND,
    PART_SWITCH_SOUND,
    TELEPORT_SOUND,
    ...Object.values(MUSIC),
  ];
  for (const key of used) {
    assert.ok(loaded.has(key), key);
  }
});

test('Title Screen plays at home, Level 1 to 3 in the rings, and Ending on the victory screen', () => {
  assert.deepEqual(MUSIC, {
    home: 'music-title-screen',
    ring1: 'music-level-1',
    ring2: 'music-level-2',
    ring3: 'music-level-3',
    ending: 'music-ending',
  });
});

test('the first file in a format the browser plays is picked', () => {
  const urls = ['/static/audio/music/ending.ogg', '/static/audio/music/ending.mp3'];
  assert.equal(playableUrl(urls, { ogg: true, mp3: true }), urls[0]);
  assert.equal(playableUrl(urls, { ogg: false, mp3: true }), urls[1]);
  assert.equal(playableUrl(urls, { ogg: false, mp3: false }), undefined);
  assert.equal(playableUrl(['/static/audio/noextension'], { ogg: true }), undefined);
});
