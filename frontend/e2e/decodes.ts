import type { Page } from '@playwright/test';

import { FILE_BYTES } from '../src/bootsizes.gen.ts';
import { MUSIC } from '../src/sounds.ts';

/** The music's tracks, by loader key. */
export const TRACKS = Object.values(MUSIC);

/** Each track's size in a format, which is also the length of the bytes the browser decodes. */
export function trackBytes(format: string): number[] {
  return TRACKS.map((key) => {
    const bytes = FILE_BYTES[key];

    return typeof bytes === 'object' ? (bytes[format] ?? 0) : 0;
  });
}

/** The music's decodes so far, counted by an init script. */
export interface Decodes {
  started: number;
  done: number;
}

/** What the init script puts on window. */
export interface DecodeWatch {
  decodes: Decodes;
  releaseDecodes: () => void;
  /** When the last music decode finished, and when the game first said it was ready, as performance.now(). */
  lastDecodedAt: number;
  readyAt: number | undefined;
}

/**
 * Counts the browser's decodes of the music, told apart from the sound
 * effects by their length, and times them against the game's start. With
 * hold, each one finishes only once releaseDecodes() is called.
 */
export async function watchDecodes(page: Page, hold: boolean): Promise<void> {
  const lengths = [...trackBytes('ogg'), ...trackBytes('mp3')];
  await page.addInitScript(
    ({ lengths: music, hold: holding }) => {
      const watch = window as unknown as DecodeWatch;
      const decodes = { started: 0, done: 0 };
      let release = (): void => undefined;
      const gate = holding
        ? new Promise<void>((resolve) => {
            release = resolve;
          })
        : Promise.resolve();
      watch.decodes = decodes;
      watch.releaseDecodes = () => {
        release();
      };
      watch.lastDecodedAt = 0;
      const readyYet = (): void => {
        if (window.voidmarch?.ready === true) {
          watch.readyAt = performance.now();
        } else {
          requestAnimationFrame(readyYet);
        }
      };
      requestAnimationFrame(readyYet);
      const decode = BaseAudioContext.prototype.decodeAudioData; // eslint-disable-line @typescript-eslint/unbound-method -- called with the context below
      BaseAudioContext.prototype.decodeAudioData = function (
        this: BaseAudioContext,
        data: ArrayBuffer,
        success?: DecodeSuccessCallback | null,
        failure?: DecodeErrorCallback | null,
      ): Promise<AudioBuffer> {
        if (!music.includes(data.byteLength)) {
          return decode.call(this, data, success, failure);
        }
        decodes.started += 1;

        return decode.call(
          this,
          data,
          (buffer) => {
            void gate.then(() => {
              decodes.done += 1;
              watch.lastDecodedAt = performance.now();
              success?.(buffer);
            });
          },
          failure,
        );
      };
    },
    { lengths, hold },
  );
}

/** The music's decodes so far. */
export const decodes = (page: Page): Promise<Decodes> => page.evaluate(() => ({ ...(window as unknown as DecodeWatch).decodes }));

/** Lets the music's held decodes finish. */
export async function releaseDecodes(page: Page): Promise<void> {
  await page.evaluate(() => {
    (window as unknown as DecodeWatch).releaseDecodes();
  });
}
