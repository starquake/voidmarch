import assert from 'node:assert/strict';
import { test } from 'node:test';

import { readVersionLabel, versionLabel } from './versionlabel.ts';

const stamp = { env: 'production', version: '1.2.0', commit: '5b441bf', date: '2026-12-29T12:00:00Z' };

test('staging and production show the tag they were deployed from, else the version (#442, decisions 1 and 3)', () => {
  assert.equal(versionLabel({ ...stamp, deployEnv: 'production', releaseTag: 'v1.2.0' }), 'v1.2.0');
  assert.equal(versionLabel({ ...stamp, deployEnv: 'staging', releaseTag: 'v1.2.0-rc.1' }), 'v1.2.0-rc.1');
  assert.equal(versionLabel({ ...stamp, deployEnv: 'production' }), 'v1.2.0');
  assert.equal(versionLabel({ ...stamp, deployEnv: 'staging', releaseTag: '' }), 'v1.2.0');
  assert.equal(versionLabel({ ...stamp, deployEnv: 'staging', version: '' }), '5b441bf');
});

test('development and test show the commit (#442, decision 1)', () => {
  assert.equal(versionLabel({ ...stamp, deployEnv: 'development' }), '5b441bf');
  assert.equal(versionLabel({ ...stamp, deployEnv: 'test', releaseTag: 'v1.2.0' }), '5b441bf');
});

test('a preview shows its pull request and the commit (#442, decision 1)', () => {
  assert.equal(versionLabel({ ...stamp, commit: 'f6d3684', deployEnv: 'preview', prNumber: 578 }), 'pr-578 f6d3684');
  assert.equal(versionLabel({ ...stamp, commit: 'f6d3684', deployEnv: 'preview' }), 'f6d3684');
  assert.equal(versionLabel({ ...stamp, deployEnv: 'preview', prNumber: 578, commit: '' }), undefined);
});

test('any other server shows the commit (#442, decision 4)', () => {
  assert.equal(versionLabel(stamp), '5b441bf');
  assert.equal(versionLabel({ ...stamp, commit: '5b441bf-dirty', deployEnv: 'moon' }), '5b441bf-dirty');
});

test('an answer that says too little makes no label', () => {
  for (const info of [undefined, null, 'v1.2.0', 42, {}, { commit: 7 }, { deployEnv: 'production', version: 1 }]) {
    assert.equal(versionLabel(info), undefined, JSON.stringify(info));
  }
});

test('readVersionLabel asks /version, uncached, and makes the label', async () => {
  let asked: { url: string; init: RequestInit | undefined } | undefined;
  const fetcher = ((url: string, init?: RequestInit) => {
    asked = { url, init };

    return Promise.resolve(new Response(JSON.stringify({ ...stamp, deployEnv: 'production', releaseTag: 'v1.2.0' })));
  }) as typeof fetch;

  assert.equal(await readVersionLabel(fetcher), 'v1.2.0');
  assert.equal(asked?.url, '/version');
  assert.equal(asked.init?.cache, 'no-store');
  assert.ok(asked.init.signal instanceof AbortSignal);
});

test('readVersionLabel makes no label when the read fails, and never throws (#442, decision 6)', async () => {
  const failing: (typeof fetch)[] = [
    () => Promise.resolve(new Response('oops', { status: 500 })),
    () => Promise.resolve(new Response('not json')),
    () => Promise.reject(new TypeError('offline')),
  ];
  for (const fetcher of failing) {
    assert.equal(await readVersionLabel(fetcher), undefined);
  }
});

test('readVersionLabel gives up on a server that never answers', async () => {
  const hanging = ((_url: string, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        reject(init.signal?.reason as Error);
      });
    })) as typeof fetch;

  assert.equal(await readVersionLabel(hanging, 10), undefined);
});
