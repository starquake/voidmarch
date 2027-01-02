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

test('knownToken is undefined when the server knows none', async () => {
  assert.equal(await knownToken(['a'], knows([]).fetcher), undefined);
  assert.equal(await knownToken(['a'], knows(['other']).fetcher), undefined);
});

test('knownToken rejects when the server gives no answer, which is not "not known" (#667)', async () => {
  const notJSON = (() => Promise.resolve(new Response('<html>', { status: 200 }))) as typeof fetch;
  const failures: Record<string, typeof fetch> = {
    'no connection': noFetch,
    'the limit': reply(429, { error: 'too many questions' }),
    'a request timeout': reply(408, {}),
    'a sign-in in front of the game': reply(401, {}),
    'a block in front of the game': reply(403, {}),
    'a proxy that does not know the page': reply(404, {}),
    'a server error': reply(500, { known: ['a'] }),
    'a proxy without its server': reply(502, {}),
    'another page': notJSON,
    'no list': reply(200, {}),
    'null': reply(200, null),
  };
  for (const [name, fetcher] of Object.entries(failures)) {
    await assert.rejects(knownToken(['a'], fetcher), name);
  }
});

test('knownToken is undefined when the server refuses the question itself: asking again never helps (#667)', async () => {
  for (const status of [400, 413, 415]) {
    assert.equal(await knownToken(['a'], reply(status, { error: 'no' })), undefined, String(status));
  }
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
  await assert.rejects(knownToken(['a'], stalled, 10));
  assert.equal(signal?.aborted, true);
});

/** Waits for nothing, and records the pauses it was asked for; it stops the questions after the given number of them. */
const pauses = (most = Infinity): { again: (ms: number) => Promise<boolean>; asked: number[] } => {
  const asked: number[] = [];

  return {
    asked,
    again: (ms) => {
      asked.push(ms);

      return Promise.resolve(asked.length < most);
    },
  };
};

/** A fetch that gives each answer in turn, and the last one from then on. */
const inTurn = (...answers: (typeof fetch)[]): typeof fetch => {
  let next = 0;

  return (url, init) => {
    const answer = answers[Math.min(next, answers.length - 1)] ?? noFetch;
    next++;

    return answer(url, init);
  };
};

/** For a visit that gets its answer at once: it never pauses. */
const never = (): Promise<boolean> => Promise.reject(new Error('paused'));

test('rememberedToken uses the saved token without asking the server', async () => {
  const store = memoryStore();
  saveToken('saved', store);
  setTokenAside('old', store);
  assert.equal(await rememberedToken(never, noFetch, store), 'saved');
});

test('rememberedToken asks nothing on a first visit', async () => {
  assert.equal(await rememberedToken(never, noFetch, memoryStore()), undefined);
});

test('rememberedToken saves again the newest set-aside token the server knows (#581)', async () => {
  const store = memoryStore();
  for (const token of ['older', 'old', 'unknown']) {
    setTokenAside(token, store);
  }
  assert.equal(await rememberedToken(never, knows(['older', 'old']).fetcher, store), 'old');
  assert.equal(loadToken(store), 'old');
  assert.deepEqual(loadOldTokens(store), ['unknown', 'older']);
});

test('rememberedToken keeps the set-aside tokens when the server knows none', async () => {
  const store = memoryStore();
  setTokenAside('unknown', store);
  assert.equal(await rememberedToken(never, knows([]).fetcher, store), undefined);
  assert.equal(loadToken(store), undefined);
  assert.deepEqual(loadOldTokens(store), ['unknown']);
});

test('rememberedToken asks again after a failed question, and gives the old account back (#667)', async () => {
  const store = memoryStore();
  for (const token of ['old', 'unknown']) {
    setTokenAside(token, store);
  }
  const wait = pauses();
  const fetcher = inTurn(noFetch, reply(429, {}), reply(500, {}), knows(['old']).fetcher);
  assert.equal(await rememberedToken(wait.again, fetcher, store), 'old');
  assert.deepEqual(wait.asked, [1000, 2000, 4000]);
  assert.equal(loadToken(store), 'old');
  assert.deepEqual(loadOldTokens(store), ['unknown']);
});

test('rememberedToken is undefined when a failed question is followed by a real "not known" (#667)', async () => {
  const store = memoryStore();
  setTokenAside('unknown', store);
  const wait = pauses();
  assert.equal(await rememberedToken(wait.again, inTurn(noFetch, knows([]).fetcher), store), undefined);
  assert.deepEqual(wait.asked, [1000]);
  assert.deepEqual(loadOldTokens(store), ['unknown']);
});

test('rememberedToken keeps asking at the longest pause, until it is told to stop (#667)', async () => {
  const store = memoryStore();
  setTokenAside('old', store);
  const wait = pauses(8);
  assert.equal(await rememberedToken(wait.again, noFetch, store), undefined);
  assert.deepEqual(wait.asked, [1000, 2000, 4000, 8000, 15_000, 15_000, 15_000, 15_000]);
  assert.deepEqual(loadOldTokens(store), ['old'], 'the token stays for the next visit');
});

test('rememberedToken uses the token another tab saved during a pause (#667)', async () => {
  const store = memoryStore();
  setTokenAside('old', store);
  const again = (): Promise<boolean> => {
    saveToken('other tab', store);

    return Promise.resolve(true);
  };
  assert.equal(await rememberedToken(again, noFetch, store), 'other tab');
});
