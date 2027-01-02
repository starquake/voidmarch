import { create } from '@bufbuild/protobuf';

import {
  ClientMessageSchema,
  type CaptainSpoke,
  type EnemyDestroyed,
  type EnemyFired,
  type RemoteShot,
  type ShotEnded,
  type SquadronJoined,
  type PickupDropped,
  type PickupTaken,
  type DerelictRescued,
  type SectorCleared,
  type EventStarted,
  type EventEnded,
  type Frontier as FrontierMessage,
  type BossFell,
  type RaidEnded,
  type RaidWarned,
  type SeasonWon,
  type ServerMessage,
  type Standings,
  type Squadrons,
  type Welcome,
} from '../gen/voidmarch/v1/messages_pb.js';
import type { FiredShot, Ship } from '../simwasm.ts';
import { decodeServer, encodeClient, type WireFormat } from './codec.ts';
import { toShipState, toWeapon } from './mapping.ts';
import { SnapshotReader, type ReadSnapshot } from './snapshots.ts';

/** The server closes with this when it doesn't know the token (it restarted). */
export const CLOSE_UNKNOWN_TOKEN = 4001;
/** The server closes with this when the player joined again from another tab (#353). */
export const CLOSE_REPLACED = 4002;
/** The server closes with this after Full. */
export const CLOSE_TRY_AGAIN_LATER = 1013;

const BACKOFF_MS = [1000, 2000, 4000, 8000] as const;
const MAX_BACKOFF_MS = 10_000;
const FULL_RETRY_MS = 10_000;
/** WebSocket.OPEN, as a number so the tests need no browser. */
const OPEN = 1;

/** The part of the browser's WebSocket this uses, so tests can stand in. */
export interface SocketLike {
  readonly readyState: number;
  binaryType: BinaryType;
  onopen: ((event: Event) => void) | null;
  onmessage: ((event: MessageEvent) => void) | null;
  onclose: ((event: CloseEvent) => void) | null;
  send(data: string | Uint8Array<ArrayBuffer>): void;
  close(code?: number, reason?: string): void;
}

export interface ConnectionEvents {
  welcome(welcome: Welcome): void;
  snapshot(snapshot: ReadSnapshot): void;
  shot(shot: RemoteShot): void;
  left(playerId: string): void;
  /** The frontier is full; the connection retries on its own. */
  full(): void;
  /** The server forgot the token; the player must register again. */
  unknownToken(): void;
  /** Another tab of the same player took over; the connection waits for start. */
  replaced(): void;
  /** The link dropped; the connection is retrying. */
  disconnected(): void;
  enemyFired(fired: EnemyFired): void;
  enemyDestroyed(destroyed: EnemyDestroyed): void;
  /** Another player's shot hit something; remove it. */
  shotEnded(ended: ShotEnded): void;
  /** The squadrons changed. */
  squadrons(list: Squadrons): void;
  /** The player is in a squadron now. */
  squadronJoined(joined: SquadronJoined): void;
  /** Joining a squadron was refused, with the reason to show. */
  squadronRefused(reason: string): void;
  /** A kill dropped a part (#77). */
  pickupDropped(dropped: PickupDropped): void;
  /** A pickup was collected, and who gained what. */
  pickupTaken(taken: PickupTaken): void;
  /** A derelict was rescued (#52). */
  derelictRescued(rescued: DerelictRescued): void;
  /** A sector's garrison is destroyed (#99). */
  sectorCleared(cleared: SectorCleared): void;
  /** A world event began, or ended won or lost (#102). */
  eventStarted(started: EventStarted): void;
  eventEnded(ended: EventEnded): void;
  /** Which sectors are open changed (#123). */
  frontier(frontier: FrontierMessage): void;
  /** A siege boss fell, and what it gave the players near it (#125). */
  bossFell(fell: BossFell): void;
  /** The season is won, with its result (#156). */
  seasonWon(won: SeasonWon): void;
  /** The season so far changed (#167). */
  standings(standings: Standings): void;
  /** A Dreadnought is coming to raid a sector, or has left one (#223). */
  raidWarned(warned: RaidWarned): void;
  raidEnded(ended: RaidEnded): void;
  /** This player's respawn charges changed (#433). */
  respawnCharges(charges: number): void;
  /** A boss's captain said a line (#417). */
  captainSpoke(spoke: CaptainSpoke): void;
}

export interface Timers {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface ConnectionOptions {
  url: string;
  token: string;
  format: WireFormat;
  events: ConnectionEvents;
  socket?: (url: string) => SocketLike;
  /** The socket the page opened while the game got ready (#560), if any: the first connection uses it while it is still connecting or open. */
  early?: () => SocketLike | undefined;
  timers?: Timers;
  /** Called for each message that arrives, before it is read, for the stutter recorder (#481). */
  received?: () => void;
}

const browserTimers: Timers = {
  setTimeout: (fn, ms) => window.setTimeout(fn, ms),
  clearTimeout: (handle) => {
    window.clearTimeout(handle as number);
  },
};

/**
 * One player's link to the server: Hello, then states at the server's tick
 * rate and a message per shot. It reconnects on its own, so the game keeps
 * running offline and picks the others up again when the server is back,
 * except after another tab of the same player took over.
 */
export class Connection {
  private readonly options: ConnectionOptions;
  private readonly makeSocket: (url: string) => SocketLike;
  private readonly timers: Timers;
  private early: (() => SocketLike | undefined) | undefined;
  private socket: SocketLike | undefined;
  private retry: unknown;
  private attempts = 0;
  private stopped = false;
  private welcomed = false;
  private stateIntervalMs = 50;
  private lastStateAt = Number.NEGATIVE_INFINITY;
  private readonly snapshots = new SnapshotReader();

  constructor(options: ConnectionOptions) {
    this.options = options;
    this.makeSocket = options.socket ?? ((url) => new WebSocket(url));
    this.timers = options.timers ?? browserTimers;
    this.early = options.early;
  }

  /** Whether the server has welcomed this connection and it is still open. */
  get connected(): boolean {
    return this.welcomed;
  }

  start(): void {
    this.stopped = false;
    this.open();
  }

  stop(): void {
    this.stopped = true;
    this.takeEarly()?.close(1000);
    this.timers.clearTimeout(this.retry);
    this.socket?.close(1000);
    this.socket = undefined;
    this.welcomed = false;
  }

  /** Sends the ship's state past the throttle, for a change the server must not miss, such as a fitted part (#110). */
  sendStateNow(ship: Ship): void {
    if (this.welcomed) {
      this.send(create(ClientMessageSchema, { kind: { case: 'state', value: toShipState(ship) } }));
    }
  }

  /** Sends the ship's state at the server's tick rate. */
  sendState(ship: Ship, nowMs: number): void {
    if (!this.welcomed || nowMs - this.lastStateAt < this.stateIntervalMs) {
      return;
    }
    // Paced from the last send, not this frame, so a 60 Hz display still sends at the tick rate (#232).
    this.lastStateAt += this.stateIntervalMs;
    if (nowMs - this.lastStateAt >= this.stateIntervalMs) {
      this.lastStateAt = nowMs;
    }
    this.send(create(ClientMessageSchema, { kind: { case: 'state', value: toShipState(ship) } }));
  }

  /** Joins the named squadron, or starts a new one when name is empty. */
  sendChooseSquadron(name: string): void {
    if (this.welcomed) {
      this.send(create(ClientMessageSchema, { kind: { case: 'chooseSquadron', value: { name } } }));
    }
  }

  /** Says our ship, down, respawned beside a squadmate, which uses a respawn charge (#433). */
  sendRespawnBeside(): void {
    if (this.welcomed) {
      this.send(create(ClientMessageSchema, { kind: { case: 'respawnBeside', value: {} } }));
    }
  }

  /** Sends a shot under its projectile-pool id, which a hit later reports. */
  sendShot(shot: FiredShot): void {
    if (!this.welcomed) {
      return;
    }
    this.send(
      create(ClientMessageSchema, {
        kind: {
          case: 'shot',
          value: {
            id: shot.id,
            weapon: toWeapon(shot.weapon),
            muzzle: shot.muzzle,
            x: shot.x,
            y: shot.y,
            angle: shot.angle,
          },
        },
      }),
    );
  }

  /** Reports that one of our shots hit an enemy; the server trusts it. */
  /** Reports a hit on an enemy: by a shot, a shard of its burst, or a ram (shot 0); goesOn when a piercing shot carries on (#72). */
  sendHit(enemyId: number, shotId: number, damage: number, shard = 0, goesOn = false): void {
    if (this.welcomed) {
      this.send(create(ClientMessageSchema, { kind: { case: 'hit', value: { enemyId, shotId, damage, shard, goesOn } } }));
    }
  }

  /** Sends the squadron to a sector (#101); the server keeps it only if it's uncleared. */
  sendPickMission(sector: string): void {
    if (this.welcomed) {
      this.send(create(ClientMessageSchema, { kind: { case: 'pickMission', value: { sector } } }));
    }
  }

  /** Starts an attack on a cleared sector at once, lasting seconds or the usual time for 0; a development server only (#102, #411). */
  sendDevStartAttack(sector: string, seconds = 0): void {
    if (this.welcomed) {
      this.send(create(ClientMessageSchema, { kind: { case: 'devStartAttack', value: { sector, seconds } } }));
    }
  }

  /** Sends a Dreadnought raiding the sector the ship is in at once; a development server only (#223). */
  sendDevStartRaid(): void {
    if (this.welcomed) {
      this.send(create(ClientMessageSchema, { kind: { case: 'devStartRaid', value: {} } }));
    }
  }

  /** Raises the fitted weapon a tier; a development server only (#413). */
  sendDevRaiseWeapon(): void {
    if (this.welcomed) {
      this.send(create(ClientMessageSchema, { kind: { case: 'devRaiseWeapon', value: {} } }));
    }
  }

  /** Asks for the season's result as if it were won now; a development server only (#156). */
  sendDevSeasonWon(): void {
    if (this.welcomed) {
      this.send(create(ClientMessageSchema, { kind: { case: 'devSeasonWon', value: {} } }));
    }
  }

  /** Says our ship flew over a pickup; the server decides who gets it. */
  sendCollect(id: number): void {
    if (this.welcomed) {
      this.send(create(ClientMessageSchema, { kind: { case: 'collect', value: { id } } }));
    }
  }

  /** The early socket, once, while it is still connecting or open; one that closed is replaced at once, with no wait (#560). */
  private takeEarly(): SocketLike | undefined {
    const early = this.early?.();
    this.early = undefined;

    return early !== undefined && early.readyState <= OPEN ? early : undefined;
  }

  private open(): void {
    const socket = this.takeEarly() ?? this.makeSocket(this.options.url);
    socket.binaryType = 'arraybuffer';
    const hello = (): void => {
      this.send(create(ClientMessageSchema, { kind: { case: 'hello', value: { token: this.options.token } } }), socket);
    };
    // An early socket may have opened before anyone listened.
    if (socket.readyState === OPEN) {
      hello();
    } else {
      socket.onopen = hello;
    }
    socket.onmessage = (event) => {
      this.receive(event.data as string | ArrayBuffer);
    };
    socket.onclose = (event) => {
      this.closed(socket, event.code);
    };
    this.socket = socket;
  }

  private receive(data: string | ArrayBuffer): void {
    this.options.received?.();
    this.dispatch(decodeServer(data));
  }

  /** Hands a message to its event; a batch's messages in the order the server made them (#242). */
  private dispatch(message: ServerMessage): void {
    const events = this.options.events;
    switch (message.kind.case) {
      case 'batch':
        for (const inner of message.kind.value.messages) {
          this.dispatch(inner);
        }
        break;
      case 'welcome':
        this.welcomed = true;
        this.attempts = 0;
        // A new connection: the server tells this one everything again.
        this.snapshots.reset();
        if (message.kind.value.tickRate > 0) {
          this.stateIntervalMs = 1000 / message.kind.value.tickRate;
        }
        events.welcome(message.kind.value);
        break;
      case 'snapshot':
        events.snapshot(this.snapshots.read(message.kind.value));
        break;
      case 'shot':
        events.shot(message.kind.value);
        break;
      case 'left':
        events.left(message.kind.value.playerId);
        break;
      case 'full':
        events.full();
        break;
      case 'enemyFired':
        events.enemyFired(message.kind.value);
        break;
      case 'enemyDestroyed':
        events.enemyDestroyed(message.kind.value);
        break;
      case 'shotEnded':
        events.shotEnded(message.kind.value);
        break;
      case 'squadrons':
        events.squadrons(message.kind.value);
        break;
      case 'squadronJoined':
        events.squadronJoined(message.kind.value);
        break;
      case 'squadronRefused':
        events.squadronRefused(message.kind.value.reason);
        break;
      case 'pickupDropped':
        events.pickupDropped(message.kind.value);
        break;
      case 'pickupTaken':
        events.pickupTaken(message.kind.value);
        break;
      case 'derelictRescued':
        events.derelictRescued(message.kind.value);
        break;
      case 'sectorCleared':
        events.sectorCleared(message.kind.value);
        break;
      case 'eventStarted':
        events.eventStarted(message.kind.value);
        break;
      case 'eventEnded':
        events.eventEnded(message.kind.value);
        break;
      case 'frontier':
        events.frontier(message.kind.value);
        break;
      case 'bossFell':
        events.bossFell(message.kind.value);
        break;
      case 'seasonWon':
        events.seasonWon(message.kind.value);
        break;
      case 'standings':
        events.standings(message.kind.value);
        break;
      case 'raidWarned':
        events.raidWarned(message.kind.value);
        break;
      case 'raidEnded':
        events.raidEnded(message.kind.value);
        break;
      case 'respawnCharges':
        events.respawnCharges(message.kind.value.charges);
        break;
      case 'captainSpoke':
        events.captainSpoke(message.kind.value);
        break;
      default:
    }
  }

  private closed(socket: SocketLike, code: number): void {
    if (socket !== this.socket) {
      return;
    }
    this.socket = undefined;
    this.welcomed = false;
    if (this.stopped) {
      return;
    }
    this.options.events.disconnected();
    if (code === CLOSE_UNKNOWN_TOKEN) {
      this.options.events.unknownToken();

      return;
    }
    if (code === CLOSE_REPLACED) {
      // Reconnecting would push the other tab out in turn, and so on (#353).
      this.options.events.replaced();

      return;
    }

    const delay =
      code === CLOSE_TRY_AGAIN_LATER ? FULL_RETRY_MS : (BACKOFF_MS[this.attempts] ?? MAX_BACKOFF_MS);
    this.attempts++;
    this.retry = this.timers.setTimeout(() => {
      this.open();
    }, delay);
  }

  private send(message: Parameters<typeof encodeClient>[0], socket = this.socket): void {
    // A closing socket throws, or logs an error, until its close event comes (#548).
    if (socket?.readyState !== OPEN) {
      return;
    }
    const data = encodeClient(message, this.options.format);
    // protobuf-es always allocates a plain ArrayBuffer, never a shared one.
    socket.send(typeof data === 'string' ? data : (data as Uint8Array<ArrayBuffer>));
  }
}
