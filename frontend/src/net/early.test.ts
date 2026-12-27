import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { SocketLike } from './connection.ts';
import { EarlySocket, gameSocketUrl } from './early.ts';

const socket = {} as SocketLike;

test('the socket goes to the server of the page, secure on a secure page', () => {
  assert.equal(gameSocketUrl({ protocol: 'https:', host: 'voidmarch.example' }), 'wss://voidmarch.example/ws');
  assert.equal(gameSocketUrl({ protocol: 'http:', host: '127.0.0.1:8080' }), 'ws://127.0.0.1:8080/ws');
});

test('the socket opens once the token is known, and is taken once (#560)', async () => {
  let resolve: (token: string | undefined) => void = () => undefined;
  const token = new Promise<string | undefined>((r) => {
    resolve = r;
  });
  let opened = 0;
  const early = new EarlySocket(
    token,
    () => {
      opened++;

      return socket;
    },
  );
  await Promise.resolve();
  assert.equal(opened, 0, 'not before the downloads are done and the name is known');

  resolve('tok');
  await Promise.resolve();
  assert.equal(opened, 1);
  assert.equal(early.take(), socket);
  assert.equal(early.take(), undefined);
});

test('playing alone opens no socket (#560)', async () => {
  let opened = 0;
  const early = new EarlySocket(Promise.resolve(undefined), () => {
    opened++;

    return socket;
  });
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(opened, 0);
  assert.equal(early.take(), undefined);
});

test('a socket taken before it opened is never opened (#560)', async () => {
  let opened = 0;
  const early = new EarlySocket(Promise.resolve('tok'), () => {
    opened++;

    return socket;
  });
  assert.equal(early.take(), undefined);
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(opened, 0, 'the connection made its own');
});
