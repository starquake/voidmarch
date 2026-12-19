import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  clearToken,
  loadAudioSettings,
  loadBloomBroken,
  loadControlMode,
  loadDisplaySettings,
  loadIntroSeen,
  loadLastSquadron,
  loadSeenSeason,
  loadToken,
  loadViewSettings,
  saveAudioSettings,
  saveBloomBroken,
  saveControlMode,
  saveDisplaySettings,
  saveIntroSeen,
  saveLastSquadron,
  saveSeenSeason,
  saveToken,
  saveViewSettings,
} from './settings.ts';

const memoryStore = (): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> => {
  const data = new Map<string, string>();

  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
};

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
  store.setItem('voidmarch.audio', '{"sound": 64, "music": 150}');
  assert.deepEqual(loadAudioSettings(store), { sound: 60, music: 100 });
  store.setItem('voidmarch.audio', '{"sound": -10, "music": 87}');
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

test('rotation is free and effects are unpicked by default, and both are remembered (#145, #234)', () => {
  assert.deepEqual(loadViewSettings(memoryStore()), { snapRotation: false, effects: undefined });
  const store = memoryStore();
  saveViewSettings({ snapRotation: true, effects: false }, store);
  assert.deepEqual(loadViewSettings(store), { snapRotation: true, effects: false });
  saveViewSettings({ snapRotation: true, effects: undefined }, store);
  assert.deepEqual(loadViewSettings(store), { snapRotation: true, effects: undefined }, 'effects the player never picked stay unpicked');
  store.setItem('voidmarch.view', '{"snapRotation": "yes", "effects": false}');
  assert.deepEqual(loadViewSettings(store), { snapRotation: false, effects: false }, 'damaged fields fall back one by one');
  store.setItem('voidmarch.view', 'not json');
  assert.deepEqual(loadViewSettings(store), { snapRotation: false, effects: undefined });
  assert.doesNotThrow(() => {
    saveViewSettings({ snapRotation: true, effects: false }, brokenStore);
  });
  assert.deepEqual(loadViewSettings(brokenStore), { snapRotation: false, effects: undefined });
});

test('the token is kept, loaded and forgotten', () => {
  const store = memoryStore();
  assert.equal(loadToken(store), undefined);
  saveToken('abc', store);
  assert.equal(loadToken(store), 'abc');
  clearToken(store);
  assert.equal(loadToken(store), undefined);
});

test('denied storage has no token and does not throw', () => {
  assert.equal(loadToken(brokenStore), undefined);
  assert.equal(loadToken(undefined), undefined);
  assert.doesNotThrow(() => {
    saveToken('abc', brokenStore);
    clearToken(brokenStore);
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
