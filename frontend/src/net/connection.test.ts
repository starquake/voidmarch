import assert from 'node:assert/strict';
import { test } from 'node:test';

import { create, fromBinary, fromJsonString, toBinary, toJsonString } from '@bufbuild/protobuf';

import {
  ClientMessageSchema,
  ServerMessageSchema,
  Weapon,
  type ClientMessage,
  type ServerMessage,
} from '../gen/voidmarch/v1/messages_pb.js';
import type { Ship } from '../simwasm.ts';
import {
  CLOSE_REPLACED,
  CLOSE_TRY_AGAIN_LATER,
  CLOSE_UNKNOWN_TOKEN,
  Connection,
  type ConnectionEvents,
  type SocketLike,
  type Timers,
} from './connection.ts';

/** A ship at (x, y), at rest, with the default parts. */
const createShip = (x: number, y: number): Ship => ({
  x,
  y,
  vx: 0,
  vy: 0,
  angle: -Math.PI / 2,
  thrusting: false,
  loadout: { weapon: 'autoCannon', engine: 'base', shield: 'front', weaponTier: 0, engineTier: 0, shieldTier: 0 },
  damage: 0,
  shield: 3,
  sinceHit: 0,
  downFor: 0,
  revive: 0,
  cooldown: 0,
  charging: 0,
  nextMuzzle: 0,
  rotationSnap: 0,
});

class FakeSocket implements SocketLike {
  binaryType: BinaryType = 'blob';
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  /** The browser's numbers: 0 connecting, 1 open, 2 closing, 3 closed. */
  readyState = 0;
  sent: (string | Uint8Array<ArrayBuffer>)[] = [];
  closedWith: number | undefined;

  send(data: string | Uint8Array<ArrayBuffer>): void {
    if (this.readyState !== 1) {
      throw new Error('send on a socket that is not open');
    }
    this.sent.push(data);
  }

  close(code?: number): void {
    this.closedWith = code;
    this.readyState = Math.max(this.readyState, 2);
  }

  open(): void {
    this.readyState = 1;
    this.onopen?.({} as Event);
  }

  /** The close has started, and onclose has not come yet. */
  closing(): void {
    this.readyState = 2;
  }

  deliver(message: ServerMessage): void {
    const bytes = toBinary(ServerMessageSchema, message);
    this.onmessage?.({ data: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) } as MessageEvent);
  }

  /** Delivers message as a text frame, as the server answers a ?wire=json page. */
  deliverJson(message: ServerMessage): void {
    this.onmessage?.({ data: toJsonString(ServerMessageSchema, message) } as MessageEvent);
  }

  drop(code: number): void {
    this.readyState = 3;
    this.onclose?.({ code } as CloseEvent);
  }

  messages(): ClientMessage[] {
    return this.sent.map((data) =>
      typeof data === 'string' ? fromJsonString(ClientMessageSchema, data) : fromBinary(ClientMessageSchema, data),
    );
  }
}

class FakeTimers implements Timers {
  pending: { fn: () => void; ms: number }[] = [];

  setTimeout(fn: () => void, ms: number): unknown {
    this.pending.push({ fn, ms });

    return this.pending.length;
  }

  clearTimeout(): void {
    this.pending = [];
  }

  fire(): number | undefined {
    const next = this.pending.shift();
    next?.fn();

    return next?.ms;
  }
}

interface Recorded {
  events: string[];
}

/** A connection on fake sockets; early is a socket the page opened before the game was ready (#560). */
function setup(
  format: 'binary' | 'json' = 'binary',
  early?: FakeSocket,
): { conn: Connection; sockets: FakeSocket[]; timers: FakeTimers; log: Recorded } {
  const sockets: FakeSocket[] = [];
  const timers = new FakeTimers();
  const log: Recorded = { events: [] };
  const events: ConnectionEvents = {
    welcome: (w) => log.events.push(`welcome ${w.playerId}`),
    snapshot: (s) => log.events.push(['snapshot', s.tick, ...s.players.map((p) => p.playerId)].join(' ')),
    shot: (s) => log.events.push(`shot ${s.playerId}`),
    left: (id) => log.events.push(`left ${id}`),
    full: () => log.events.push('full'),
    unknownToken: () => log.events.push('unknown token'),
    replaced: () => log.events.push('replaced'),
    disconnected: () => log.events.push('disconnected'),
    enemyFired: (f) => log.events.push(`enemy fired ${f.enemyId}`),
    enemyDestroyed: (d) => log.events.push(`enemy destroyed ${d.enemyId}`),
    shotEnded: (e) => log.events.push(`shot ended ${e.playerId}:${e.shotId}`),
    squadrons: (list) => log.events.push(`squadrons ${String(list.squadrons.length)}`),
    squadronJoined: (j) => log.events.push(`joined ${j.name}`),
    squadronRefused: (reason) => log.events.push(`squadron refused ${reason}`),
    pickupDropped: (p) => log.events.push(`pickup dropped ${p.id}`),
    pickupTaken: (p) => log.events.push(`pickup taken ${p.id} by ${p.playerId}`),
    derelictRescued: (r) => log.events.push(`derelict ${r.derelictId} rescued by ${r.playerId}`),
    sectorCleared: (c) => log.events.push(`sector ${c.sector} cleared`),
    eventStarted: (e) => log.events.push(`event in ${e.event?.sector ?? ''}`),
    eventEnded: (e) => log.events.push(`event ${e.won ? 'won' : 'lost'}`),
    frontier: (f) => log.events.push(`frontier ${String(f.openRings)} ${f.opened.join(',')}`),
    bossFell: (f) => log.events.push(`boss fell, ${String(f.gains.length)} gains`),
    seasonWon: (w) => log.events.push(`season won in ${String(w.seconds)} s`),
    standings: (s) => log.events.push(`standings ${String(s.players.length)}`),
    raidWarned: (w) => log.events.push(`raid on ${w.sector}`),
    raidEnded: (e) => log.events.push(`raider ${String(e.enemyId)} ${e.drivenOff ? 'driven off' : 'left'}`),
    respawnCharges: (charges) => log.events.push(`respawn charges ${String(charges)}`),
    captainSpoke: (s) => log.events.push(`captain ${String(s.captain)} line ${String(s.line)}`),
  };
  const conn = new Connection({
    url: 'ws://test/ws',
    token: 'tok',
    format,
    events,
    timers,
    socket: () => {
      const socket = new FakeSocket();
      sockets.push(socket);

      return socket;
    },
    ...(early === undefined ? {} : { early: () => early }),
  });

  return { conn, sockets, timers, log };
}

const welcome = (tickRate = 20): ServerMessage =>
  create(ServerMessageSchema, { kind: { case: 'welcome', value: { playerId: 'me', tickRate } } });

function welcomed(format: 'binary' | 'json' = 'binary'): ReturnType<typeof setup> & { socket: FakeSocket } {
  const s = setup(format);
  s.conn.start();
  const socket = s.sockets[0];
  assert.ok(socket !== undefined);
  socket.open();
  socket.deliver(welcome());

  return { ...s, socket };
}

test('the connection says hello with its token and reads arraybuffers', () => {
  const { conn, sockets } = setup();
  conn.start();
  const socket = sockets[0];
  assert.ok(socket !== undefined);
  assert.equal(socket.binaryType, 'arraybuffer');

  socket.open();
  const hello = socket.messages()[0];
  assert.ok(hello?.kind.case === 'hello');
  assert.equal(hello.kind.value.token, 'tok');
});

test('a socket opened early says hello on its open, once the game is ready (#560)', () => {
  const early = new FakeSocket();
  const { conn, sockets } = setup('binary', early);
  conn.start();
  assert.equal(sockets.length, 0, 'no second socket');
  assert.equal(early.binaryType, 'arraybuffer');
  assert.deepEqual(early.sent, []);

  early.open();
  assert.deepEqual(
    early.messages().map((m) => m.kind.case),
    ['hello'],
  );
});

test('a socket that opened before the game was ready says hello as soon as it is (#560)', () => {
  const early = new FakeSocket();
  early.open();
  const { conn, sockets } = setup('binary', early);
  assert.deepEqual(early.sent, [], 'nothing before the game is ready');

  conn.start();
  assert.equal(sockets.length, 0);
  const hello = early.messages()[0];
  assert.ok(hello?.kind.case === 'hello');
  assert.equal(hello.kind.value.token, 'tok');
});

test('a socket that closed before the game was ready is replaced at once, with no wait (#560)', () => {
  const early = new FakeSocket();
  early.drop(1006);
  const { conn, sockets, timers, log } = setup('binary', early);
  conn.start();
  assert.equal(sockets.length, 1, 'a new socket');
  assert.equal(timers.pending.length, 0, 'made at once');
  assert.deepEqual(log.events, []);

  sockets[0]?.open();
  assert.equal(sockets[0]?.messages()[0]?.kind.case, 'hello');
  assert.deepEqual(early.sent, []);
});

test('a socket that is closing when the game is ready is replaced at once (#560)', () => {
  const early = new FakeSocket();
  early.open();
  early.closing();
  const { conn, sockets } = setup('binary', early);
  conn.start();
  assert.equal(sockets.length, 1);
  assert.deepEqual(early.sent, []);
});

test('the early socket serves the first connection only (#560)', () => {
  const early = new FakeSocket();
  const { conn, sockets, timers } = setup('binary', early);
  conn.start();
  early.open();
  early.deliver(welcome());
  assert.equal(conn.connected, true);
  early.drop(1006);
  assert.equal(timers.fire(), 1000);
  assert.equal(sockets.length, 1, 'the reconnect makes a new socket');
});

test('stop before the game is ready closes the early socket (#560)', () => {
  const early = new FakeSocket();
  const { conn, sockets } = setup('binary', early);
  conn.stop();
  assert.equal(early.closedWith, 1000);
  conn.start();
  assert.equal(sockets.length, 1, 'a start after it makes a new socket');
});

test('JSON mode sends text frames', () => {
  const { socket } = welcomed('json');
  assert.equal(typeof socket.sent[0], 'string');
});

test('server messages reach their events', () => {
  const { conn, socket, log } = welcomed();
  socket.deliver(create(ServerMessageSchema, { kind: { case: 'snapshot', value: { tick: 7 } } }));
  socket.deliver(create(ServerMessageSchema, { kind: { case: 'shot', value: { playerId: 'mo' } } }));
  socket.deliver(create(ServerMessageSchema, { kind: { case: 'left', value: { playerId: 'mo' } } }));
  socket.deliver(create(ServerMessageSchema, { kind: { case: 'enemyFired', value: { enemyId: 3 } } }));
  socket.deliver(create(ServerMessageSchema, { kind: { case: 'enemyDestroyed', value: { enemyId: 3 } } }));
  socket.deliver(create(ServerMessageSchema, { kind: { case: 'shotEnded', value: { playerId: 'mo', shotId: 9 } } }));
  socket.deliver(create(ServerMessageSchema, { kind: { case: 'pickupDropped', value: { id: 4 } } }));
  socket.deliver(create(ServerMessageSchema, { kind: { case: 'pickupTaken', value: { id: 4, playerId: 'mo' } } }));
  socket.deliver(create(ServerMessageSchema, { kind: { case: 'derelictRescued', value: { derelictId: 5, playerId: 'mo' } } }));
  socket.deliver(create(ServerMessageSchema, { kind: { case: 'sectorCleared', value: { sector: 'C3' } } }));
  socket.deliver(create(ServerMessageSchema, { kind: { case: 'eventStarted', value: { event: { sector: 'D3' } } } }));
  socket.deliver(create(ServerMessageSchema, { kind: { case: 'eventEnded', value: { won: true } } }));
  socket.deliver(create(ServerMessageSchema, { kind: { case: 'frontier', value: { openRings: 1, opened: ['D2'] } } }));
  socket.deliver(create(ServerMessageSchema, { kind: { case: 'bossFell', value: { gains: [{ playerId: 'me' }] } } }));
  socket.deliver(create(ServerMessageSchema, { kind: { case: 'seasonWon', value: { seconds: 3600n } } }));
  socket.deliver(create(ServerMessageSchema, { kind: { case: 'standings', value: { players: [{ playerId: 'mo' }] } } }));
  socket.deliver(create(ServerMessageSchema, { kind: { case: 'raidWarned', value: { sector: 'E4' } } }));
  socket.deliver(create(ServerMessageSchema, { kind: { case: 'raidEnded', value: { enemyId: 8, drivenOff: true } } }));
  socket.deliver(create(ServerMessageSchema, { kind: { case: 'respawnCharges', value: { charges: 2 } } }));
  socket.deliver(create(ServerMessageSchema, { kind: { case: 'captainSpoke', value: { captain: 3, line: 4 } } }));
  assert.deepEqual(log.events, [
    'welcome me',
    'snapshot 7',
    'shot mo',
    'left mo',
    'enemy fired 3',
    'enemy destroyed 3',
    'shot ended mo:9',
    'pickup dropped 4',
    'pickup taken 4 by mo',
    'derelict 5 rescued by mo',
    'sector C3 cleared',
    'event in D3',
    'event won',
    'frontier 1 D2',
    'boss fell, 1 gains',
    'season won in 3600 s',
    'standings 1',
    'raid on E4',
    'raider 8 driven off',
    'respawn charges 2',
    'captain 3 line 4',
  ]);
  assert.equal(conn.connected, true);
});

test("a batch's messages reach their events in the order they come, in either wire format", () => {
  for (const format of ['binary', 'json'] as const) {
    const { socket, log } = welcomed(format);
    const batch = create(ServerMessageSchema, {
      kind: {
        case: 'batch',
        value: {
          messages: [
            create(ServerMessageSchema, { kind: { case: 'shot', value: { playerId: 'mo' } } }),
            create(ServerMessageSchema, { kind: { case: 'left', value: { playerId: 'mo' } } }),
            create(ServerMessageSchema, { kind: { case: 'enemyFired', value: { enemyId: 3 } } }),
            create(ServerMessageSchema, { kind: { case: 'snapshot', value: { tick: 8 } } }),
          ],
        },
      },
    });
    if (format === 'json') {
      socket.deliverJson(batch);
    } else {
      socket.deliver(batch);
    }
    socket.deliver(create(ServerMessageSchema, { kind: { case: 'snapshot', value: { tick: 9 } } }));
    assert.deepEqual(
      log.events,
      ['welcome me', 'shot mo', 'left mo', 'enemy fired 3', 'snapshot 8', 'snapshot 9'],
      format,
    );
  }
});

test('state is sent at most at the tick rate, and only once welcomed', () => {
  const { conn, sockets } = setup();
  conn.start();
  const socket = sockets[0];
  assert.ok(socket !== undefined);
  socket.open();
  const ship = createShip(5, 6);
  conn.sendState(ship, 0);
  assert.equal(socket.messages().length, 1, 'only the hello before the welcome');

  socket.deliver(welcome(20));
  conn.sendState(ship, 1000);
  conn.sendState(ship, 1030);
  conn.sendState(ship, 1050);
  const states = socket.messages().filter((m) => m.kind.case === 'state');
  assert.equal(states.length, 2);
  assert.equal(states[0]?.kind.case === 'state' ? states[0].kind.value.x : 0, 5);
});

test('state goes out at the tick rate whatever the display rate', () => {
  for (const hz of [60, 120, 144]) {
    const { conn, socket } = welcomed();
    const ship = createShip(5, 6);
    for (let frame = 0; frame < hz * 10; frame++) {
      // Frames come up to half a millisecond early or late.
      conn.sendState(ship, 1000 + (frame * 1000) / hz + (((frame * 7919) % 11) - 5) / 10);
    }
    const sent = socket.messages().filter((m) => m.kind.case === 'state').length;
    assert.ok(sent >= 199 && sent <= 200, `${String(sent)} states in 10 s at ${String(hz)} Hz`);
  }
});

test('a send held up by a long frame does not burst to catch up', () => {
  const { conn, socket } = welcomed();
  const ship = createShip(5, 6);
  conn.sendState(ship, 1000);
  conn.sendState(ship, 1500); // a long frame
  conn.sendState(ship, 1517);
  conn.sendState(ship, 1534);
  conn.sendState(ship, 1550);
  assert.equal(socket.messages().filter((m) => m.kind.case === 'state').length, 3);
});

test('a state sent now skips the throttle, once welcomed', () => {
  const { conn, sockets } = setup();
  conn.start();
  const socket = sockets[0];
  assert.ok(socket !== undefined);
  socket.open();
  const ship = createShip(5, 6);
  conn.sendStateNow(ship);
  assert.equal(socket.messages().length, 1, 'only the hello before the welcome');

  socket.deliver(welcome(20));
  conn.sendState(ship, 1000);
  conn.sendStateNow(ship);
  conn.sendStateNow(ship);
  assert.equal(socket.messages().filter((m) => m.kind.case === 'state').length, 3);
});

test('a development attack names its sector', () => {
  const { conn, socket } = welcomed();
  conn.sendDevStartAttack('E4');
  const sent = socket.messages().at(-1);
  assert.equal(sent?.kind.case === 'devStartAttack' ? sent.kind.value.sector : '', 'E4');
  assert.equal(sent?.kind.case === 'devStartAttack' ? sent.kind.value.seconds : -1, 0);
});

test('a short development attack says how long it lasts (#411)', () => {
  const { conn, socket } = welcomed();
  conn.sendDevStartAttack('E4', 45);
  const sent = socket.messages().at(-1);
  assert.equal(sent?.kind.case === 'devStartAttack' ? sent.kind.value.seconds : 0, 45);
});

test('a development season win is asked for', () => {
  const { conn, socket } = welcomed();
  conn.sendDevSeasonWon();
  assert.equal(socket.messages().at(-1)?.kind.case, 'devSeasonWon');
});

test('a development weapon raise is asked for (#413)', () => {
  const { conn, socket } = welcomed();
  conn.sendDevRaiseWeapon();
  assert.equal(socket.messages().at(-1)?.kind.case, 'devRaiseWeapon');
});

test('a development raid is asked for', () => {
  const { conn, socket } = welcomed();
  conn.sendDevStartRaid();
  assert.equal(socket.messages().at(-1)?.kind.case, 'devStartRaid');
});

test('a mission pick names its sector', () => {
  const { conn, socket } = welcomed();
  conn.sendPickMission('C3');
  const sent = socket.messages().at(-1);
  assert.equal(sent?.kind.case === 'pickMission' ? sent.kind.value.sector : '', 'C3');
});

test('shots carry their pool ids and the wire weapon', () => {
  const { conn, socket } = welcomed();
  conn.sendShot({ id: 1, weapon: 'rockets', muzzle: 1, x: 1, y: 2, angle: 0.5 });
  conn.sendShot({ id: 2, weapon: 'zapper', muzzle: 0, x: 1, y: 2, angle: 0.5 });
  const shots = socket.messages().flatMap((m) => (m.kind.case === 'shot' ? [m.kind.value] : []));
  assert.deepEqual(
    shots.map((s) => [s.id, s.weapon, s.muzzle]),
    [
      [1, Weapon.ROCKETS, 1],
      [2, Weapon.ZAPPER, 0],
    ],
  );
});

test('shots before the welcome are not sent', () => {
  const { conn, sockets } = setup();
  conn.start();
  conn.sendShot({ id: 1, weapon: 'rockets', muzzle: 1, x: 1, y: 2, angle: 0.5 });
  assert.deepEqual(sockets[0]?.sent, []);
});

test('a dropped connection retries with growing waits, reset by a welcome', () => {
  const { conn, sockets, timers } = setup();
  conn.start();
  sockets[0]?.drop(1006);
  assert.equal(conn.connected, false);
  assert.equal(timers.fire(), 1000);
  sockets[1]?.drop(1006);
  assert.equal(timers.fire(), 2000);
  sockets[2]?.drop(1006);
  assert.equal(timers.fire(), 4000);
  sockets[3]?.drop(1006);
  assert.equal(timers.fire(), 8000);
  sockets[4]?.drop(1006);
  assert.equal(timers.fire(), 10_000);

  sockets[5]?.open();
  sockets[5]?.deliver(welcome());
  sockets[5]?.drop(1006);
  assert.equal(timers.fire(), 1000);
});

test('a normal close by the server reconnects a second later', () => {
  const { conn, socket, sockets, timers, log } = welcomed();
  socket.drop(1000);
  assert.deepEqual(log.events, ['welcome me', 'disconnected']);
  assert.equal(conn.connected, false);
  assert.equal(timers.fire(), 1000);
  assert.equal(sockets.length, 2);
});

test('a new connection reads its snapshots afresh, as the server tells it everything again (#240)', () => {
  const { socket, sockets, timers, log } = welcomed();
  const seat = (tick: number, info?: { playerId: string }): ServerMessage =>
    create(ServerMessageSchema, { kind: { case: 'snapshot', value: { tick, seats: [info === undefined ? { seat: 1 } : { seat: 1, info }] } } });
  socket.deliver(seat(1, { playerId: 'mo' }));
  socket.deliver(seat(2));
  socket.drop(1006);
  timers.fire();
  sockets[1]?.open();
  sockets[1]?.deliver(welcome());
  sockets[1]?.deliver(seat(3));
  sockets[1]?.deliver(seat(4, { playerId: 'sanne' }));
  assert.deepEqual(log.events, ['welcome me', 'snapshot 1 mo', 'snapshot 2 mo', 'disconnected', 'welcome me', 'snapshot 3', 'snapshot 4 sanne']);
});

test('a connection replaced by another tab says so and does not reconnect', () => {
  const { conn, socket, sockets, timers, log } = welcomed();
  socket.drop(CLOSE_REPLACED);
  assert.deepEqual(log.events, ['welcome me', 'disconnected', 'replaced']);
  assert.equal(conn.connected, false);
  assert.equal(timers.pending.length, 0);
  assert.equal(sockets.length, 1);
});

test('start after a replacement connects again, with the first wait on the next drop', () => {
  const { conn, socket, sockets, timers } = welcomed();
  socket.drop(CLOSE_REPLACED);
  conn.start();
  assert.equal(sockets.length, 2);
  sockets[1]?.open();
  sockets[1]?.deliver(welcome());
  assert.equal(conn.connected, true);
  sockets[1]?.drop(1006);
  assert.equal(timers.fire(), 1000);
});

test('a full frontier is reported and retried later', () => {
  const { conn, sockets, timers, log } = setup();
  conn.start();
  sockets[0]?.open();
  sockets[0]?.deliver(create(ServerMessageSchema, { kind: { case: 'full', value: {} } }));
  sockets[0]?.drop(CLOSE_TRY_AGAIN_LATER);
  assert.deepEqual(log.events, ['full', 'disconnected']);
  assert.equal(timers.fire(), 10_000);
  assert.equal(sockets.length, 2);
});

test('an unknown token stops the connection and asks for a new name', () => {
  const { conn, sockets, timers, log } = setup();
  conn.start();
  sockets[0]?.drop(CLOSE_UNKNOWN_TOKEN);
  assert.deepEqual(log.events, ['disconnected', 'unknown token']);
  assert.equal(timers.pending.length, 0);
});

test('stop closes the socket and does not reconnect', () => {
  const { conn, socket, timers } = welcomed();
  conn.stop();
  assert.equal(socket.closedWith, 1000);
  socket.drop(1000);
  assert.equal(timers.pending.length, 0);
  assert.equal(conn.connected, false);
});

test('nothing is sent on a socket that is closing, before its close event (#548)', () => {
  const { conn, socket } = welcomed();
  const before = socket.sent.length;
  socket.closing();
  conn.sendState(createShip(1, 2), 1000);
  conn.sendStateNow(createShip(1, 2));
  conn.sendHit(3, 9, 4);
  assert.equal(socket.sent.length, before);
});

test('hits are reported once welcomed', () => {
  const { conn, socket } = welcomed();
  conn.sendHit(3, 9, 4);
  const hits = socket.messages().flatMap((m) => (m.kind.case === 'hit' ? [m.kind.value] : []));
  assert.deepEqual(
    hits.map((h) => [h.enemyId, h.shotId, h.damage]),
    [[3, 9, 4]],
  );
});

test('hits before the welcome are not sent', () => {
  const { conn, sockets } = setup();
  conn.start();
  conn.sendHit(3, 9, 4);
  assert.deepEqual(sockets[0]?.sent, []);
});

test('a hit carries what the server needs', () => {
  const { conn, socket } = welcomed();
  conn.sendState(createShip(1, 2), 1000);
  conn.sendHit(7, 5, 1);
  const kinds = socket.messages().map((m) => m.kind);
  assert.ok(kinds.some((k) => k.case === 'hit' && k.value.enemyId === 7 && k.value.shotId === 5));
});

test('a respawn beside a squadmate is sent, and only once welcomed (#433)', () => {
  const early = setup();
  early.conn.start();
  early.sockets[0]?.open();
  early.conn.sendRespawnBeside();
  assert.equal(early.sockets[0]?.messages().length, 1, 'only the hello');

  const { conn, socket } = welcomed();
  conn.sendRespawnBeside();
  const kinds = socket.messages().map((m) => m.kind.case);
  assert.equal(kinds.filter((k) => k === 'respawnBeside').length, 1);
});

test('a collect names its pickup, and only once welcomed', () => {
  const early = setup();
  early.conn.start();
  early.conn.sendCollect(4);
  assert.deepEqual(early.sockets[0]?.sent, []);

  const { conn, socket } = welcomed();
  conn.sendCollect(4);
  const collects = socket.messages().flatMap((m) => (m.kind.case === 'collect' ? [m.kind.value.id] : []));
  assert.deepEqual(collects, [4]);
});
