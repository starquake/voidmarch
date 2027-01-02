import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

import type Phaser from 'phaser';

import { playCut } from './soundcut.ts';

/** Phaser's own sound, which needs no browser but an audio context. */
const WebAudioSound = createRequire(import.meta.url)('../node_modules/phaser/src/sound/webaudio/WebAudioSound.js') as new (manager: object, key: string) => Phaser.Sound.WebAudioSound;

const NOW = 20;

/** A sound manager on a fake audio context, which keeps when each sound starts, its offset and its duration. */
function manager(): { add: (key: string) => Phaser.Sound.WebAudioSound; starts: number[][]; sounds: Phaser.Sound.WebAudioSound[] } {
  const starts: number[][] = [];
  const sounds: Phaser.Sound.WebAudioSound[] = [];
  const param = (): object => ({ value: 1, setValueAtTime: () => undefined });
  const node = (): object => ({ gain: param(), connect: () => undefined, disconnect: () => undefined });
  const fake = {
    game: { cache: { audio: { get: () => ({ duration: 30 }) } } },
    context: {
      currentTime: NOW,
      createGain: node,
      createBufferSource: () => ({
        ...node(),
        playbackRate: param(),
        detune: param(),
        start: (...when: number[]) => {
          starts.push(when);
        },
        stop: () => undefined,
      }),
    },
    destination: node(),
    rate: 1,
    detune: 0,
    mute: false,
    volume: 1,
  };

  return {
    starts,
    sounds,
    add: (key) => {
      const sound = new WebAudioSound(fake, key);
      sounds.push(sound);

      return sound;
    },
  };
}

test('a part of a file starts after its delay, and the sound goes once it has ended', () => {
  const sounds = manager();
  playCut(sounds, 'sfx-captain-klaed', { name: '7', start: 3.5, duration: 0.5 }, { volume: 0.4, rate: 1.05, delay: 0.12 });
  assert.deepEqual(sounds.starts, [[NOW + 0.12, 3.5, 0.5]]);
  const [sound] = sounds.sounds;
  assert.ok(sound !== undefined && !sound.pendingRemove);
  sound.emit('complete', sound);
  assert.ok(sound.pendingRemove);
});
