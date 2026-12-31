import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  MAX_OLD_TOKENS,
  loadAudioSettings,
  clearCrtBroken,
  loadBloomBroken,
  loadCrtBroken,
  loadControlMode,
  loadDisplaySettings,
  loadIntroSeen,
  loadLastSquadron,
  loadOldTokens,
  loadSeenSeason,
  loadToken,
  loadViewSettings,
  saveAudioSettings,
  saveBloomBroken,
  saveCrtBroken,
  saveControlMode,
  saveDisplaySettings,
  saveIntroSeen,
  saveLastSquadron,
  saveSeenSeason,
  saveToken,
  saveViewSettings,
  reuseOldToken,
  setTokenAside,
} from './settings.ts';
import { memoryStore } from './testutil/storage.ts';

const brokenStore: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> = {
  getItem: () => {
    throw new Error('denied');
  },
  setItem: () => {
    throw new Error('denied');
  },
  removeItem: () => {
    throw new Error('denied');
  },
};

test('the control mode defaults to screen-relative', () => {
  assert.equal(loadControlMode(memoryStore()), 'screen');
  assert.equal(loadControlMode(undefined), 'screen');
});

test('a saved control mode is loaded back', () => {
  const store = memoryStore();
  saveControlMode('ship', store);
  assert.equal(loadControlMode(store), 'ship');
});

test('an unknown saved value falls back to screen-relative', () => {
  const store = memoryStore();
  store.setItem('voidmarch.controlMode', 'joystick');
  assert.equal(loadControlMode(store), 'screen');
});

test('denied storage neither throws nor remembers', () => {
  assert.doesNotThrow(() => {
    saveControlMode('ship', brokenStore);
  });
  assert.equal(loadControlMode(brokenStore), 'screen');
});

test('sound and music are at 100% by default', () => {
  assert.deepEqual(loadAudioSettings(memoryStore()), { sound: 100, music: 100 });
  assert.deepEqual(loadAudioSettings(undefined), { sound: 100, music: 100 });
});

test('saved volumes are loaded back', () => {
  const store = memoryStore();
  saveAudioSettings({ sound: 30, music: 0 }, store);
  assert.deepEqual(loadAudioSettings(store), { sound: 30, music: 0 });
});

test('an old on/off save turns on into 100% and off into off (#437)', () => {
  const store = memoryStore();
  store.setItem('voidmarch.audio', '{"muted": false, "music": true}');
  assert.deepEqual(loadAudioSettings(store), { sound: 100, music: 100 });
  store.setItem('voidmarch.audio', '{"muted": true, "music": false}');
  assert.deepEqual(loadAudioSettings(store), { sound: 0, music: 0 });
  store.setItem('voidmarch.audio', '{"muted": false, "music": false}');
  assert.deepEqual(loadAudioSettings(store), { sound: 100, music: 0 });
});

test('an old save with the sound off loads the music off too, since it silenced the music (#437)', () => {
  const store = memoryStore();
  store.setItem('voidmarch.audio', '{"muted": true, "music": true}');
  assert.deepEqual(loadAudioSettings(store), { sound: 0, music: 0 });
  store.setItem('voidmarch.audio', '{"muted": true}');
  assert.deepEqual(loadAudioSettings(store), { sound: 0, music: 0 });
  store.setItem('voidmarch.audio', '{"muted": true, "sound": 40, "music": 70}');
  assert.deepEqual(loadAudioSettings(store), { sound: 40, music: 70 }, 'saved volumes win');
});

test('a saved volume off its steps snaps to the nearest one, within 0 to 100', () => {
  const store = memoryStore();
  store.setItem('voidmarch.audio', '{"sound": 62, "music": 150}');
  assert.deepEqual(loadAudioSettings(store), { sound: 60, music: 100 });
  store.setItem('voidmarch.audio', '{"sound": -10, "music": 88}');
  assert.deepEqual(loadAudioSettings(store), { sound: 0, music: 90 });
});

test('damaged sound settings fall back field by field', () => {
  const store = memoryStore();
  store.setItem('voidmarch.audio', '{"sound": "loud", "music": 50}');
  assert.deepEqual(loadAudioSettings(store), { sound: 100, music: 50 });
  store.setItem('voidmarch.audio', '{"muted": "yes", "music": false}');
  assert.deepEqual(loadAudioSettings(store), { sound: 100, music: 0 });
  store.setItem('voidmarch.audio', 'not json');
  assert.deepEqual(loadAudioSettings(store), { sound: 100, music: 100 });
  store.setItem('voidmarch.audio', '42');
  assert.deepEqual(loadAudioSettings(store), { sound: 100, music: 100 });
});

test('denied storage keeps the default sound settings', () => {
  assert.doesNotThrow(() => {
    saveAudioSettings({ sound: 0, music: 20 }, brokenStore);
  });
  assert.deepEqual(loadAudioSettings(brokenStore), { sound: 100, music: 100 });
});

test('the display runs at its own rate, at full resolution, pixel-perfect, with the mouse kept in, by default, and all are remembered', () => {
  const defaults = { fpsCap: false, cssPixels: false, pointerLock: true, pixelPerfect: true };
  const changed = { fpsCap: true, cssPixels: true, pointerLock: false, pixelPerfect: false };
  assert.deepEqual(loadDisplaySettings(memoryStore()), defaults);
  const store = memoryStore();
  saveDisplaySettings(changed, store);
  assert.deepEqual(loadDisplaySettings(store), changed);
  store.setItem('voidmarch.display', '{"fpsCap": 1, "cssPixels": true, "pointerLock": "no", "pixelPerfect": 0}');
  assert.deepEqual(loadDisplaySettings(store), { ...defaults, cssPixels: true }, 'damaged fields fall back one by one');
  store.setItem('voidmarch.display', '{"fpsCap": true, "cssPixels": false, "pointerLock": false, "pixelPerfect": true, "fullscreen": true}');
  assert.deepEqual(loadDisplaySettings(store), { ...defaults, fpsCap: true, pointerLock: false }, 'a fullscreen setting the test preview saved is ignored');
  store.setItem('voidmarch.display', '{"fpsCap": true, "cssPixels": false}');
  assert.deepEqual(loadDisplaySettings(store), { ...defaults, fpsCap: true }, 'settings saved before #408 keep the mouse in');
  store.setItem('voidmarch.display', '{"fpsCap": true, "cssPixels": true, "pointerLock": false}');
  assert.deepEqual(loadDisplaySettings(store), { ...changed, pixelPerfect: true }, 'settings saved before #475 are pixel-perfect');
  store.setItem('voidmarch.display', 'not json');
  assert.deepEqual(loadDisplaySettings(store), defaults);
  assert.doesNotThrow(() => {
    saveDisplaySettings(changed, brokenStore);
  });
  assert.deepEqual(loadDisplaySettings(brokenStore), defaults);
});

test('rotation is free, and effects and the look are unpicked by default, and all are remembered (#145, #234, #600)', () => {
  const defaults = { snapRotation: false, effects: undefined, look: undefined };
  assert.deepEqual(loadViewSettings(memoryStore()), defaults);
  const store = memoryStore();
  saveViewSettings({ snapRotation: true, effects: false, look: 'scanlines' }, store);
  assert.deepEqual(loadViewSettings(store), { snapRotation: true, effects: false, look: 'scanlines' });
  saveViewSettings({ snapRotation: true, effects: undefined, look: undefined }, store);
  assert.deepEqual(loadViewSettings(store), { snapRotation: true, effects: undefined, look: undefined }, 'what the player never picked stays unpicked');
  store.setItem('voidmarch.view', '{"snapRotation": "yes", "effects": false, "look": "sepia"}');
  assert.deepEqual(loadViewSettings(store), { snapRotation: false, effects: false, look: undefined }, 'damaged fields fall back one by one');
  store.setItem('voidmarch.view', '{"snapRotation": true, "effects": true}');
  assert.deepEqual(loadViewSettings(store), { snapRotation: true, effects: true, look: undefined }, 'a view saved before #600 has no look picked');
  store.setItem('voidmarch.view', 'not json');
  assert.deepEqual(loadViewSettings(store), defaults);
  assert.doesNotThrow(() => {
    saveViewSettings({ snapRotation: true, effects: false, look: 'off' }, brokenStore);
  });
  assert.deepEqual(loadViewSettings(brokenStore), defaults);
});

test('the token is kept, loaded and set aside rather than forgotten (#581)', () => {
  const store = memoryStore();
  assert.equal(loadToken(store), undefined);
  assert.deepEqual(loadOldTokens(store), []);
  saveToken('abc', store);
  assert.equal(loadToken(store), 'abc');
  setTokenAside('abc', store);
  assert.equal(loadToken(store), undefined);
  assert.deepEqual(loadOldTokens(store), ['abc']);
});

test('set-aside tokens are newest first, once each, and at most five', () => {
  const store = memoryStore();
  for (const token of ['a', 'b', 'a', 'c', 'd', 'e', 'f']) {
    setTokenAside(token, store);
  }
  assert.equal(MAX_OLD_TOKENS, 5);
  assert.deepEqual(loadOldTokens(store), ['f', 'e', 'd', 'c', 'a']);
});

test('setting a token aside keeps a newer saved token, such as one another tab saved', () => {
  const store = memoryStore();
  saveToken('newer', store);
  setTokenAside('older', store);
  assert.equal(loadToken(store), 'newer');
  assert.deepEqual(loadOldTokens(store), ['older']);
});

test('a set-aside token is saved again and leaves the list when it is reused', () => {
  const store = memoryStore();
  for (const token of ['old', 'new']) {
    setTokenAside(token, store);
  }
  reuseOldToken('old', store);
  assert.equal(loadToken(store), 'old');
  assert.deepEqual(loadOldTokens(store), ['new']);
});

test('a broken list of set-aside tokens reads as empty or keeps only its tokens', () => {
  const store = memoryStore();
  for (const [saved, want] of [
    ['not json', []],
    ['{"a":1}', []],
    ['null', []],
    ['["a", 2, null, "b"]', ['a', 'b']],
    ['["a","b","c","d","e","f","g"]', ['a', 'b', 'c', 'd', 'e']],
  ] as const) {
    store.setItem('voidmarch.oldTokens', saved);
    assert.deepEqual(loadOldTokens(store), want, saved);
  }
});

test('denied storage has no token and does not throw', () => {
  assert.equal(loadToken(brokenStore), undefined);
  assert.equal(loadToken(undefined), undefined);
  assert.deepEqual(loadOldTokens(brokenStore), []);
  assert.deepEqual(loadOldTokens(undefined), []);
  assert.doesNotThrow(() => {
    saveToken('abc', brokenStore);
    setTokenAside('abc', brokenStore);
    reuseOldToken('abc', brokenStore);
  });
});

test('the last squadron is kept, and denied storage forgets it quietly', () => {
  const store = memoryStore();
  assert.equal(loadLastSquadron(store), undefined);
  saveLastSquadron('Beta', store);
  assert.equal(loadLastSquadron(store), 'Beta');
  assert.equal(loadLastSquadron(brokenStore), undefined);
  assert.doesNotThrow(() => {
    saveLastSquadron('Beta', brokenStore);
  });
});

test('the season whose victory screen was seen is remembered', () => {
  const store = memoryStore();
  assert.equal(loadSeenSeason(store), undefined);
  saveSeenSeason('1800000000', store);
  assert.equal(loadSeenSeason(store), '1800000000');
  saveSeenSeason('1800000000', brokenStore);
  assert.equal(loadSeenSeason(brokenStore), undefined);
});

test('a bloom found broken is remembered', () => {
  const store = memoryStore();
  assert.equal(loadBloomBroken(store), false);
  saveBloomBroken(store);
  assert.equal(loadBloomBroken(store), true);
  assert.doesNotThrow(() => {
    saveBloomBroken(brokenStore);
  });
  assert.equal(loadBloomBroken(brokenStore), false);
});

test('a CRT filter found broken is remembered, apart from the bloom (#600)', () => {
  const store = memoryStore();
  assert.equal(loadCrtBroken(store), false);
  saveCrtBroken(store);
  assert.equal(loadCrtBroken(store), true);
  assert.equal(loadBloomBroken(store), false);
  clearCrtBroken(store);
  assert.equal(loadCrtBroken(store), false, 'and forgotten, to try it again');
  assert.doesNotThrow(() => {
    saveCrtBroken(brokenStore);
    clearCrtBroken(brokenStore);
  });
  assert.equal(loadCrtBroken(brokenStore), false);
});

test('the intro screen, once closed, is remembered as seen (#193)', () => {
  const store = memoryStore();
  assert.equal(loadIntroSeen(store), false);
  saveIntroSeen(store);
  assert.equal(loadIntroSeen(store), true);
  assert.doesNotThrow(() => {
    saveIntroSeen(brokenStore);
  });
  assert.equal(loadIntroSeen(brokenStore), false, 'without storage it shows each visit');
});
