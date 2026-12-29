import assert from 'node:assert/strict';
import { test } from 'node:test';

import { KNOWN_TOKEN_TIMEOUT_MS, RegisterError, knownToken, nameProblem, register, rememberedToken } from './name.ts';
import { loadOldTokens, loadToken, saveToken, setTokenAside } from './settings.ts';
import { memoryStore } from './testutil/storage.ts';

test('names follow the server rules', () => {
  for (const name of ['Mo', 'Joost-2', 'space_pilot', 'Zoë', '  Sanne  ', 'x'.repeat(16)]) {
    assert.equal(nameProblem(name), undefined, name);
  }
  assert.match(nameProblem('') ?? '', /Pick a name/);
  assert.match(nameProblem('   ') ?? '', /Pick a name/);
  assert.match(nameProblem('x'.repeat(17)) ?? '', /at most 16/);
  assert.match(nameProblem('Mo!') ?? '', /letters, digits/);
  assert.match(nameProblem('<b>') ?? '', /letters, digits/);
});

const reply =
  (status: number, body: unknown): typeof fetch =>
  () =>
    Promise.resolve(new Response(JSON.stringify(body), { status }));

test('register posts the trimmed name and returns the token', async () => {
  let sent: RequestInit | undefined;
  const fetcher = ((_url: string, init?: RequestInit) => {
    sent = init;

    return Promise.resolve(new Response(JSON.stringify({ token: 'tok' }), { status: 201 }));
  }) as typeof fetch;

  assert.equal(await register('  Mo ', fetcher), 'tok');
  assert.equal(sent?.body, JSON.stringify({ name: 'Mo' }));
  assert.equal((sent.headers as Record<string, string>)['Content-Type'], 'application/json');
});

test('register passes on the server refusal', async () => {
  await assert.rejects(register('Mo', reply(400, { error: 'a name is 1 to 16 letters' })), (err: unknown) => {
    assert.ok(err instanceof RegisterError);
    assert.match(err.message, /a name is/);

    return true;
  });
  await assert.rejects(register('Mo', reply(500, {})), /500/);
});

test('register passes on the registration limit', async () => {
  const limited = reply(429, { error: 'too many new names from your address, try again in a minute' });
  await assert.rejects(register('Mo', limited), (err: unknown) => {
    assert.ok(err instanceof RegisterError);
    assert.match(err.message, /try again in a minute/);

    return true;
  });
});

/** A fetch that answers with the tokens the server knows, and records what it was sent. */
const knows = (known: readonly string[]): { fetcher: typeof fetch; asked: unknown[] } => {
  const asked: unknown[] = [];
  const fetcher = ((url: string, init?: RequestInit) => {
    asked.push({ url, method: init?.method, body: JSON.parse(init?.body as string) as unknown });

    return Promise.resolve(new Response(JSON.stringify({ known }), { status: 200 }));
  }) as typeof fetch;

  return { fetcher, asked };
};

const noFetch = (() => Promise.reject(new Error('asked the server'))) as typeof fetch;

test('knownToken posts the tokens in the body and returns the first one the server knows', async () => {
  const server = knows(['c', 'b']);
  assert.equal(await knownToken(['a', 'b', 'c'], server.fetcher), 'b');
  assert.deepEqual(server.asked, [{ url: '/api/players/known', method: 'POST', body: { tokens: ['a', 'b', 'c'] } }]);
});

test('knownToken asks nothing without tokens', async () => {
  assert.equal(await knownToken([], noFetch), undefined);
});

test('knownToken is undefined when the server knows none or cannot answer', async () => {
  assert.equal(await knownToken(['a'], knows([]).fetcher), undefined);
  assert.equal(await knownToken(['a'], reply(200, {})), undefined);
  assert.equal(await knownToken(['a'], reply(429, { error: 'too many questions' })), undefined);
  assert.equal(await knownToken(['a'], reply(500, { known: ['a'] })), undefined);
  assert.equal(await knownToken(['a'], noFetch), undefined);
  const notJSON = (() => Promise.resolve(new Response('<html>', { status: 200 }))) as typeof fetch;
  assert.equal(await knownToken(['a'], notJSON), undefined);
});

test('knownToken gives up after its timeout, as after any other failure', async () => {
  assert.equal(KNOWN_TOKEN_TIMEOUT_MS, 5000);
  let signal: AbortSignal | undefined;
  const stalled = ((_url: string, init?: RequestInit) => {
    signal = init?.signal ?? undefined;

    return new Promise((_resolve, reject) => {
      signal?.addEventListener('abort', () => {
        reject(signal?.reason as Error);
      });
    });
  }) as typeof fetch;
  assert.equal(await knownToken(['a'], stalled, 10), undefined);
  assert.equal(signal?.aborted, true);
});

test('rememberedToken uses the saved token without asking the server', async () => {
  const store = memoryStore();
  saveToken('saved', store);
  setTokenAside('old', store);
  assert.equal(await rememberedToken(noFetch, store), 'saved');
});

test('rememberedToken asks nothing on a first visit', async () => {
  assert.equal(await rememberedToken(noFetch, memoryStore()), undefined);
});

test('rememberedToken saves again the newest set-aside token the server knows (#581)', async () => {
  const store = memoryStore();
  for (const token of ['older', 'old', 'unknown']) {
    setTokenAside(token, store);
  }
  assert.equal(await rememberedToken(knows(['older', 'old']).fetcher, store), 'old');
  assert.equal(loadToken(store), 'old');
  assert.deepEqual(loadOldTokens(store), ['unknown', 'older']);
});

test('rememberedToken keeps the set-aside tokens when the server knows none', async () => {
  const store = memoryStore();
  setTokenAside('unknown', store);
  assert.equal(await rememberedToken(knows([]).fetcher, store), undefined);
  assert.equal(loadToken(store), undefined);
  assert.deepEqual(loadOldTokens(store), ['unknown']);
});
