import assert from 'node:assert/strict';
import { test } from 'node:test';

import { MusicTracks } from './musictracks.ts';

/** A promise the test settles by hand. */
interface Pending<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason: unknown) => void;
}

const pending = <T>(): Pending<T> => {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return { promise, resolve, reject };
};

/** Lets every settled promise run its callbacks. */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 10; i++) {
    await Promise.resolve();
  }
};

/** Fakes the downloads and decodes, each settled by the test, and records what the tracks did. */
function harness(playing: ReadonlySet<string> = new Set()): {
  tracks: MusicTracks<string>;
  downloads: Map<string, Pending<ArrayBuffer>[]>;
  decodes: Pending<string>[];
  decodedBytes: ArrayBuffer[];
  held: Map<string, string>;
  ready: string[];
  failed: string[];
} {
  const downloads = new Map<string, Pending<ArrayBuffer>[]>();
  const decodes: Pending<string>[] = [];
  const decodedBytes: ArrayBuffer[] = [];
  const held = new Map<string, string>();
  const ready: string[] = [];
  const failed: string[] = [];
  const tracks = new MusicTracks<string>({
    download: (key) => {
      const download = pending<ArrayBuffer>();
      downloads.set(key, [...(downloads.get(key) ?? []), download]);

      return download.promise;
    },
    decode: (bytes) => {
      decodedBytes.push(bytes);
      const decode = pending<string>();
      decodes.push(decode);

      return decode.promise;
    },
    hold: (key, track) => held.set(key, track),
    drop: (key) => held.delete(key),
    ready: (key) => ready.push(key),
    failed: (key) => failed.push(key),
    inUse: (key) => playing.has(key),
  });

  return { tracks, downloads, decodes, decodedBytes, held, ready, failed };
}

const bytes = (size: number): ArrayBuffer => new ArrayBuffer(size);

const download = (h: ReturnType<typeof harness>, key: string, n = 0): Pending<ArrayBuffer> => {
  const d = h.downloads.get(key)?.[n];
  assert.ok(d, `download ${String(n)} of ${key}`);

  return d;
};

const decode = (h: ReturnType<typeof harness>, n: number): Pending<string> => {
  const d = h.decodes[n];
  assert.ok(d, `decode ${String(n)}`);

  return d;
};

test('a wanted track downloads, decodes, is held and reported ready', async () => {
  const h = harness();
  assert.equal(h.tracks.want('a'), false, 'not decoded yet');
  download(h, 'a').resolve(bytes(8));
  await settle();
  decode(h, 0).resolve('pcm-a');
  await settle();
  assert.deepEqual([...h.held], [['a', 'pcm-a']]);
  assert.deepEqual(h.ready, ['a']);
  assert.deepEqual(h.tracks.decoded, ['a']);
  assert.equal(h.tracks.want('a'), true, 'decoded now');
  assert.equal(h.decodes.length, 1, 'no second decode');
});

test('the decoder gets a copy, so the kept bytes decode again on a later visit', async () => {
  const h = harness();
  const file = bytes(8);
  h.tracks.want('a');
  download(h, 'a').resolve(file);
  await settle();
  decode(h, 0).resolve('pcm-a');
  await settle();
  h.tracks.want('b');
  h.tracks.release('a');
  h.tracks.want('a');
  await settle();
  assert.equal(h.downloads.get('a')?.length, 1, 'downloaded once');
  assert.equal(h.decodes.length, 2, 'decoded again');
  for (const copy of h.decodedBytes) {
    assert.notEqual(copy, file);
    assert.equal(copy.byteLength, 8);
  }
});

test('a decode that finishes after the place changed is dropped, and the new track wins (stale first)', async () => {
  const h = harness();
  h.tracks.want('a');
  download(h, 'a').resolve(bytes(8));
  await settle();
  h.tracks.want('b');
  download(h, 'b').resolve(bytes(8));
  await settle();
  decode(h, 1).resolve('pcm-b');
  await settle();
  decode(h, 0).resolve('pcm-a');
  await settle();
  assert.deepEqual([...h.held.keys()], ['b']);
  assert.deepEqual(h.ready, ['b']);
});

test('a decode that finishes after the place changed is dropped, and the new track wins (stale last)', async () => {
  const h = harness();
  h.tracks.want('a');
  download(h, 'a').resolve(bytes(8));
  await settle();
  h.tracks.want('b');
  download(h, 'b').resolve(bytes(8));
  await settle();
  decode(h, 0).resolve('pcm-a');
  await settle();
  decode(h, 1).resolve('pcm-b');
  await settle();
  assert.deepEqual([...h.held.keys()], ['b']);
  assert.deepEqual(h.ready, ['b']);
});

test('a track no longer wanted when its download arrives is not decoded at all', async () => {
  const h = harness();
  h.tracks.want('a');
  h.tracks.want('b');
  download(h, 'a').resolve(bytes(8));
  await settle();
  assert.equal(h.decodes.length, 0);
});

test('a, b, a before anything finishes decodes a once and holds only a', async () => {
  const h = harness();
  h.tracks.want('a');
  download(h, 'a').resolve(bytes(8));
  await settle();
  h.tracks.want('b');
  h.tracks.want('a');
  download(h, 'b').resolve(bytes(8));
  await settle();
  assert.equal(h.decodes.length, 1, 'b is not decoded once a is wanted again');
  decode(h, 0).resolve('pcm-a');
  await settle();
  assert.deepEqual([...h.held.keys()], ['a']);
  assert.deepEqual(h.ready, ['a']);
});

test('wanting nothing drops a decode still running', async () => {
  const h = harness();
  h.tracks.want('a');
  download(h, 'a').resolve(bytes(8));
  await settle();
  h.tracks.want(undefined);
  decode(h, 0).resolve('pcm-a');
  await settle();
  assert.equal(h.held.size, 0);
  assert.deepEqual(h.ready, []);
});

test('release drops a track that is not wanted, and keeps the wanted one', async () => {
  const h = harness(new Set(['a']));
  h.tracks.want('a');
  download(h, 'a').resolve(bytes(8));
  await settle();
  decode(h, 0).resolve('pcm-a');
  await settle();
  h.tracks.release('a');
  assert.deepEqual(h.tracks.decoded, ['a'], 'still wanted');
  h.tracks.want('b');
  assert.deepEqual(h.tracks.decoded, ['a'], 'still playing while b decodes');
  h.tracks.release('a');
  assert.deepEqual(h.tracks.decoded, []);
  assert.equal(h.held.size, 0);
  h.tracks.release('c');
  assert.equal(h.held.size, 0, 'releasing a track never held does nothing');
});

test('wanting another track drops a decoded one no sound plays, as before audio unlocks', async () => {
  const h = harness();
  h.tracks.want('a');
  download(h, 'a').resolve(bytes(8));
  await settle();
  decode(h, 0).resolve('pcm-a');
  await settle();
  h.tracks.want('b');
  assert.deepEqual(h.tracks.decoded, []);
  assert.equal(h.held.size, 0);
});

test('wanting another track keeps a decoded one a sound still plays', async () => {
  const playing = new Set(['a']);
  const h = harness(playing);
  h.tracks.want('a');
  download(h, 'a').resolve(bytes(8));
  await settle();
  decode(h, 0).resolve('pcm-a');
  await settle();
  h.tracks.want('b');
  assert.deepEqual(h.tracks.decoded, ['a']);
  playing.clear();
  h.tracks.release('a');
  assert.deepEqual(h.tracks.decoded, []);
});

test('wanting nothing, then releasing, holds nothing', async () => {
  const h = harness();
  h.tracks.want('a');
  download(h, 'a').resolve(bytes(8));
  await settle();
  decode(h, 0).resolve('pcm-a');
  await settle();
  h.tracks.want(undefined);
  h.tracks.release('a');
  assert.deepEqual(h.tracks.decoded, []);
});

test('a failed download is reported, forgotten and tried again next time', async () => {
  const h = harness();
  h.tracks.want('a');
  download(h, 'a').reject(new Error('offline'));
  await settle();
  assert.deepEqual(h.failed, ['a']);
  assert.equal(h.tracks.want('a'), false);
  download(h, 'a', 1).resolve(bytes(8));
  await settle();
  decode(h, 0).resolve('pcm-a');
  await settle();
  assert.deepEqual(h.ready, ['a']);
});

test('a failed decode is reported and tried again next time', async () => {
  const h = harness();
  h.tracks.want('a');
  download(h, 'a').resolve(bytes(8));
  await settle();
  decode(h, 0).reject(new Error('bad data'));
  await settle();
  assert.deepEqual(h.failed, ['a']);
  assert.equal(h.held.size, 0);
  h.tracks.want('a');
  await settle();
  decode(h, 1).resolve('pcm-a');
  await settle();
  assert.deepEqual(h.ready, ['a']);
  assert.equal(h.downloads.get('a')?.length, 1, 'the bytes were kept');
});

test('prefetch downloads every track one after another, the wanted one already started', async () => {
  const h = harness();
  h.tracks.want('b');
  let done = false;
  void h.tracks.prefetch(['a', 'b', 'c']).then((ok) => {
    done = ok;
  });
  await settle();
  assert.deepEqual([...h.downloads.keys()], ['b', 'a'], 'one at a time');
  download(h, 'a').resolve(bytes(8));
  await settle();
  assert.deepEqual([...h.downloads.keys()], ['b', 'a'], 'waits for b, already on its way');
  download(h, 'b').resolve(bytes(8));
  await settle();
  assert.deepEqual([...h.downloads.keys()], ['b', 'a', 'c']);
  assert.equal(done, false);
  download(h, 'c').resolve(bytes(8));
  await settle();
  assert.equal(done, true);
  assert.equal(h.decodes.length, 1, 'only the wanted track decodes');
});

test('prefetch carries on past a failed download and says not all arrived', async () => {
  const h = harness();
  let result: boolean | undefined;
  void h.tracks.prefetch(['a', 'b']).then((ok) => {
    result = ok;
  });
  await settle();
  download(h, 'a').reject(new Error('offline'));
  await settle();
  download(h, 'b').resolve(bytes(8));
  await settle();
  assert.equal(result, false);
  assert.deepEqual(h.failed, ['a']);
});
