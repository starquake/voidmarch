/** Playing a part of a sound file, for the captains' syllables (#417). */
import type Phaser from 'phaser';

/** The part: a name for it, and where it starts and how long it is in seconds. */
export interface Cut {
  name: string;
  start: number;
  duration: number;
}

type Playable = Pick<Phaser.Sound.BaseSound, 'once' | 'destroy' | 'addMarker' | 'play'>;

/**
 * Plays only cut of the sound key. The manager's own play takes the config
 * from the marker, where Phaser resets the delay before it plays.
 */
export function playCut(manager: { add: (key: string) => Playable }, key: string, cut: Cut, config: Phaser.Types.Sound.SoundConfig): void {
  const sound = manager.add(key);
  sound.once('complete', () => {
    sound.destroy();
  });
  sound.addMarker({ ...cut });
  sound.play(cut.name, config);
}
