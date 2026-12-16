import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fullscreenState, switchFullscreen, type FullscreenDocument } from './fullscreen.ts';

/** A document whose fullscreen calls are recorded; webkit gives it only the webkit names. */
function fakeDocument(options: { enabled: boolean; full: boolean; webkit?: boolean }): { doc: FullscreenDocument; calls: string[] } {
  const calls: string[] = [];
  const element = { tagName: 'HTML' } as unknown as Element;
  const doc: FullscreenDocument =
    options.webkit === true
      ? {
          documentElement: {
            webkitRequestFullscreen: () => {
              calls.push('webkitRequest');
            },
          },
          webkitExitFullscreen: () => {
            calls.push('webkitExit');
          },
          webkitFullscreenEnabled: options.enabled,
          webkitFullscreenElement: options.full ? element : null,
        }
      : {
          documentElement: {
            requestFullscreen: () => {
              calls.push('request');

              return Promise.resolve();
            },
          },
          exitFullscreen: () => {
            calls.push('exit');

            return Promise.resolve();
          },
          fullscreenEnabled: options.enabled,
          fullscreenElement: options.full ? element : null,
        };

  return { doc, calls };
}

test('the state is undefined where the browser cannot switch', () => {
  assert.equal(fullscreenState(fakeDocument({ enabled: false, full: false }).doc), undefined);
});

test('the state says whether the page is fullscreen, by either name', () => {
  assert.equal(fullscreenState(fakeDocument({ enabled: true, full: false }).doc), false);
  assert.equal(fullscreenState(fakeDocument({ enabled: true, full: true }).doc), true);
  assert.equal(fullscreenState(fakeDocument({ enabled: true, full: true, webkit: true }).doc), true);
});

test('switching asks the browser only for a change it can make', () => {
  const cases = [
    { name: 'windowed to fullscreen', options: { enabled: true, full: false }, on: true, want: ['request'] },
    { name: 'fullscreen to windowed', options: { enabled: true, full: true }, on: false, want: ['exit'] },
    { name: 'already fullscreen', options: { enabled: true, full: true }, on: true, want: [] },
    { name: 'already windowed', options: { enabled: true, full: false }, on: false, want: [] },
    { name: 'no fullscreen at all', options: { enabled: false, full: false }, on: true, want: [] },
    { name: 'webkit to fullscreen', options: { enabled: true, full: false, webkit: true }, on: true, want: ['webkitRequest'] },
    { name: 'webkit to windowed', options: { enabled: true, full: true, webkit: true }, on: false, want: ['webkitExit'] },
  ];
  for (const tc of cases) {
    const { doc, calls } = fakeDocument(tc.options);
    switchFullscreen(tc.on, doc);
    assert.deepEqual(calls, tc.want, tc.name);
  }
});

test('a refused request is swallowed', async () => {
  const doc: FullscreenDocument = {
    documentElement: { requestFullscreen: () => Promise.reject(new Error('denied')) },
    fullscreenEnabled: true,
    fullscreenElement: null,
  };
  switchFullscreen(true, doc);
  await new Promise((resolve) => setImmediate(resolve));
});
