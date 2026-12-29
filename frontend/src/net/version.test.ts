import assert from 'node:assert/strict';
import { test } from 'node:test';

import { RELOADED_KEY, VersionCheck, versionAction, type Remembered, type VersionFacts, type VersionPage } from './version.ts';

const facts = (over: Partial<VersionFacts>): VersionFacts => ({ page: 'old', server: 'new', reloadedFor: null, hidden: false, ...over });

test('versionAction reloads only when both ids are known, differ, and the page has not reloaded for the server id yet', () => {
  const cases: { name: string; facts: VersionFacts; want: string }[] = [
    { name: 'a different id', facts: facts({}), want: 'reload' },
    { name: 'the same id', facts: facts({ server: 'old' }), want: 'play' },
    { name: 'a server that sends none', facts: facts({ server: '' }), want: 'play' },
    { name: 'a page that carries none', facts: facts({ page: '' }), want: 'play' },
    { name: 'already reloaded for this id', facts: facts({ reloadedFor: 'new' }), want: 'play' },
    { name: 'reloaded for an older id', facts: facts({ reloadedFor: 'older' }), want: 'reload' },
    { name: 'no storage', facts: facts({ reloadedFor: undefined }), want: 'play' },
    { name: 'a hidden tab', facts: facts({ hidden: true }), want: 'wait' },
    { name: 'a hidden tab with the same id', facts: facts({ server: 'old', hidden: true }), want: 'play' },
  ];
  for (const c of cases) {
    assert.equal(versionAction(c.facts), c.want, c.name);
  }
});

/** A page, storage and timer the test drives by hand, and what the check did. */
function setup(over: { build?: string; storage?: () => Remembered } = {}): {
  check: VersionCheck;
  show: (state: DocumentVisibilityState) => void;
  fire: () => void;
  stored: Map<string, string>;
  listeners: Set<() => void>;
  did: string[];
  timers: number[];
} {
  const listeners = new Set<() => void>();
  let state: DocumentVisibilityState = 'visible';
  const page: VersionPage = {
    get visibilityState() {
      return state;
    },
    addEventListener: (_, l) => listeners.add(l),
    removeEventListener: (_, l) => listeners.delete(l),
  };
  const stored = new Map<string, string>();
  const storage: Remembered = {
    getItem: (key) => stored.get(key) ?? null,
    setItem: (key, value) => {
      stored.set(key, value);
    },
  };
  const did: string[] = [];
  const timers: number[] = [];
  let pending: (() => void) | undefined;
  const check = new VersionCheck({
    build: over.build ?? 'old',
    page,
    storage: over.storage ?? (() => storage),
    announce: () => did.push('announce'),
    reload: () => did.push('reload'),
    after: (ms, callback) => {
      timers.push(ms);
      pending = callback;
    },
    noticeMs: 2000,
  });

  return {
    check,
    show(next) {
      state = next;
      for (const l of [...listeners]) {
        l();
      }
    },
    fire() {
      const callback = pending;
      pending = undefined;
      callback?.();
    },
    stored,
    listeners,
    did,
    timers,
  };
}

test('a new id is remembered and announced, and the page reloads once the notice has shown', () => {
  const s = setup();

  s.check.welcome('new');

  assert.equal(s.stored.get(RELOADED_KEY), 'new', 'remembered before the reload');
  assert.deepEqual(s.did, ['announce']);
  assert.deepEqual(s.timers, [2000]);
  s.fire();
  assert.deepEqual(s.did, ['announce', 'reload']);
});

test('the same id, or none, plays on', () => {
  for (const [build, server] of [
    ['old', 'old'],
    ['old', ''],
    ['', 'new'],
  ] as const) {
    const s = setup({ build });
    s.check.welcome(server);
    assert.deepEqual(s.did, [], `${build} and ${server}`);
    assert.equal(s.stored.size, 0);
  }
});

test('after a reload for an id, the same id again plays on: no second reload', () => {
  const s = setup();
  s.stored.set(RELOADED_KEY, 'new');

  s.check.welcome('new');

  assert.deepEqual(s.did, []);
});

test('a reconnect while the notice shows does not start a second reload', () => {
  const s = setup();
  s.check.welcome('new');
  s.check.welcome('newer');
  s.fire();

  assert.deepEqual(s.did, ['announce', 'reload']);
  assert.deepEqual(s.timers, [2000]);
});

test('a browser that refuses storage plays on', () => {
  const refused = (): Remembered => {
    throw new Error('SecurityError');
  };
  const s = setup({ storage: refused });

  s.check.welcome('new');

  assert.deepEqual(s.did, []);
});

test('a browser that refuses to store the id plays on', () => {
  const full: Remembered = {
    getItem: () => null,
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
  };
  const s = setup({ storage: () => full });

  s.check.welcome('new');

  assert.deepEqual(s.did, []);
});

test('a hidden tab waits until it shows, then announces and reloads', () => {
  const s = setup();
  s.show('hidden');

  s.check.welcome('new');
  assert.deepEqual(s.did, [], 'nothing while hidden');
  assert.equal(s.stored.size, 0);

  s.show('visible');
  assert.deepEqual(s.did, ['announce']);
  assert.equal(s.listeners.size, 0, 'it stops watching');
  s.fire();
  assert.deepEqual(s.did, ['announce', 'reload']);
});

test('a tab hidden during the notice reloads once it shows again', () => {
  const s = setup();
  s.check.welcome('new');
  s.show('hidden');

  s.fire();
  assert.deepEqual(s.did, ['announce'], 'no reload while hidden');

  s.show('visible');
  assert.deepEqual(s.did, ['announce', 'reload']);
  assert.equal(s.listeners.size, 0);
});

test('a waiting tab that the server catches up with plays on', () => {
  const s = setup();
  s.show('hidden');
  s.check.welcome('new');

  s.check.welcome('old');
  assert.equal(s.listeners.size, 0, 'it stops waiting');
  s.show('visible');

  assert.deepEqual(s.did, []);
});

test('stop ends the wait', () => {
  const s = setup();
  s.show('hidden');
  s.check.welcome('new');

  s.check.stop();
  s.show('visible');

  assert.equal(s.listeners.size, 0);
  assert.deepEqual(s.did, []);
});
