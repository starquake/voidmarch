import type Phaser from 'phaser';

import type {
  CaptainSpoke,
  DerelictState,
  EnemyDestroyed,
  EnemyFired,
  PickupDropped,
  PickupGain,
  PickupTaken,
  RaidEnded,
  SeasonWon,
  SectorCleared,
  Standings,
  WorldEvent,
  SquadronInfo,
  SquadronJoined,
  Squadrons,
  Welcome,
} from '../gen/voidmarch/v1/messages_pb.js';
import { WorldEventKind } from '../gen/voidmarch/v1/messages_pb.js';
import type { WireFormat } from '../net/codec.ts';
import { Connection, type SocketLike } from '../net/connection.ts';
import { StateBuffer, type Pose } from '../net/interpolation.ts';
import {
  fromEnemyFaction,
  fromEnemyKind,
  fromLoadout,
  fromPart,
  fromPlayerStats,
  fromSeasonWon,
  fromUnlocks,
  fromWeapon,
  tierOf,
  type RemoteShip,
} from '../net/mapping.ts';
import { loadLastSquadron, loadSeenSeason, saveLastSquadron, saveSeenSeason } from '../settings.ts';
import type { StutterRecorder } from '../stutters.ts';
import type { SeasonResult } from '../victory.ts';
import { hullHitPastShield } from '../sim/hints.ts';
import { noticeAt, startNotice, type Notice } from '../sim/hud.ts';
import { missionStatsLine, type PlayerStatsRow } from '../sim/standings.ts';
import { SeasonKills } from '../net/kills.ts';
import { relabel } from '../net/label.ts';
import { moveNotice, squadronChoices, type Move, type SquadronScreen } from '../squadrons.ts';
import { TimedQueue } from '../net/remoteshots.ts';
import type { ReadSnapshot } from '../net/snapshots.ts';
import { Timeline } from '../net/timeline.ts';
import { weaponTiming } from '../sprites.ts';
import { ENEMY_RADIUS, type EnemyFaction, type EnemyKind } from '../sim/enemies.ts';
import type { WeaponId } from '../sim/loadout.ts';
import { defaultUnlocks, partLabel, tierColor, tierCss, withTiers, type PartId } from '../sim/parts.ts';
import type { PlayerVitals } from '../sim/cards.ts';
import { PICKUP_REACH, SHIELD_STATS } from '../sim/rules.gen.ts';
import { isWeapon, type BumpBody, type FrameEvents, type Sandbox, type ShipTarget, type ShotSpawn, type Target } from '../simwasm.ts';
import {
  ENEMY_SOUND_RANGE,
  ENEMY_VOLLEY_RANGE,
  MAX_DAMAGE,
  RAM_DAMAGE,
  REPAIR_LINE_ALPHA,
  REPAIR_LINE_COLOR,
  REPAIR_LINE_WIDTH,
  SHARD_DAMAGE,
  SHIP_RADIUS,
  TELEPORT_DREADNOUGHT_SIZE,
  TELEPORT_SOUND_RANGE,
  TICK_SECONDS,
  WEAPON_STATS,
} from '../sim/tuning.ts';
import { WeaponAnimator } from '../weaponframes.ts';
import type { ShipAudio } from './audio.ts';
import { EnemyView } from './enemyview.ts';
import { DerelictView } from './derelictview.ts';
import { derelictLabel, guardsGone, heldLabel, holders, rescueNotice, savedBeside } from '../net/derelict.ts';
import { bossFellBanner, RaidAnnouncer, raidEndedBanner, ringsClosedBanner } from '../net/frontier.ts';
import { repairLines } from '../net/repair.ts';
import { ALL_OPEN, missionBanner, missionCompleteBanner, sectorName, type Frontier } from '../sim/sectors.ts';
import type { MapState } from '../sim/sectormap.ts';
import { AttackReminder, EventAnnouncer, eventLine } from '../net/events.ts';
import { bossFallShakes, type BossHealth, type DrawnBoss } from '../net/boss.ts';
import { logNotice, type NoticeLog } from '../net/noticelog.ts';
import { canSave, canTake, dropOwn, droppedBy, droppedNotice, forgetGoneSquadrons, gainOwn, lostNotice, reportAgain, savedNotice, type DroppedBy } from '../net/dropped.ts';
import type { Pickup, PickupViewer, PickupsView } from './pickups.ts';
import { ShipView, type ShipParent } from './shipview.ts';

/** Where the game is with the server; 'elsewhere' while another tab of the same player plays (#353). */
export type NetStatus = 'connecting' | 'online' | 'offline' | 'full' | 'elsewhere';

/** Another player's shot, waiting for the delayed timeline. */
interface RemoteShotItem {
  from: string;
  id: number;
  shot: ShotSpawn;
}

interface Remote {
  view: ShipView;
  buffer: StateBuffer<RemoteShip>;
  animator: WeaponAnimator;
  weapon: WeaponId;
  name: string;
  color: number;
  /** The squadron shown in a player's label. */
  squadron: string;
  /** Where it was drawn this frame, for hits and bumping. */
  drawn: RemoteShip | undefined;
  /** How many of its shots reached this client (#164). */
  shotsSeen: number;
}

export interface NetPlayOptions {
  scene: Phaser.Scene;
  ships: ShipParent;
  sim: Sandbox;
  audio: ShipAudio;
  url: string;
  token: string;
  format: WireFormat;
  /** The socket the page opened while the game got ready (#560), for the first connection. */
  early: () => SocketLike | undefined;
  /** Text resolution for names, so they stay crisp at the camera's zoom. */
  labelResolution: () => number;
  /** The server forgot the token (it restarted); the player registers again. */
  onUnknownToken: () => void;
  /** Another tab of the same player took over; this one waits for playHere. */
  onReplaced: () => void;
  /** The id of the client the server serves, from each Welcome (#462); empty for none. */
  onBuild: (build: string) => void;
  /** Where the player picks a squadron when there's one to pick. */
  squadronScreen: SquadronScreen;
  /** Where pickups are drawn (#77). */
  pickups: PickupsView;
  /** A boss's captain said a line (#417). */
  onCaptain: (spoke: CaptainSpoke) => void;
  /** Records late snapshots and the messages each frame (#481). */
  stutters: StutterRecorder;
}

interface Enemy {
  view: EnemyView;
  buffer: StateBuffer<Pose>;
  /** Where it was drawn this frame, for bumping. */
  drawn: Pose | undefined;
  /** The last snapshot tick it was in. */
  lastSeen: number;
  /** The tick it was shot down at, once the server said so. */
  destroyedAt: number | undefined;
  /** A boss's health from the latest snapshot (#89). */
  health: BossHealth | undefined;
  /** The enemy a Support Ship repairs, from the latest snapshot (#184); 0 for none. */
  repairing: number;
}

/** Another player's shot that hit an enemy, waiting for the delayed timeline. */
interface ShotEnd {
  owner: string;
  shotId: number;
  /** A shard of its burst, from 1; 0 for the shot itself (#72). */
  shard: number;
}

/** An enemy volley, waiting for the delayed timeline. */
interface EnemyVolley {
  enemyId: number;
  kind: EnemyKind;
  faction: EnemyFaction;
  tick: number;
  seed: number;
  angle: number;
  /** Where the enemy was when the volley was announced, if it isn't known at tick. */
  x: number;
  y: number;
}

/** Where hits landed this frame, for sparks and flashes. */
export interface NetFrame {
  enemyHits: { x: number; y: number }[];
  hitsOnMe: { x: number; y: number }[];
  /** The bosses shot down on or near the screen this frame (#355). */
  bossFalls: number;
}

/** A derelict waiting to be rescued, for the E2E tests (#52). */
export interface DerelictDebug {
  id: number;
  /** Where it's drawn. */
  x: number;
  y: number;
  rescue: number;
  /** Whether enemies near it hold it (#114). */
  held: boolean;
}

/** An enemy as the E2E tests see it. */
export interface EnemyDebug {
  id: number;
  kind: EnemyKind;
  faction: EnemyFaction;
  x: number;
  y: number;
  /** The enemy a Support Ship repairs (#184); 0 for none. */
  repairing: number;
  /** The texture its hull is drawn with: Phaser's missing one where no sheet loaded. */
  texture: string;
}

/** An enemy that left the page, and whether it exploded (#231). */
export interface EnemyGone {
  id: number;
  exploded: boolean;
}

/** How many enemies that left the page are kept for the E2E tests. */
const ENEMIES_GONE_KEPT = 20;

/** A remote player as the E2E tests see them. */
export interface RemoteDebug {
  id: string;
  name: string;
  color: number;
  x: number;
  y: number;
  /** How many of its shots reached this client, so a spec can watch one player's shots (#164). */
  shotsSeen: number;
}

const now = (): number => performance.now();

/** A player's name label, with their squadron once they have one. */
const playerLabel = (name: string, squadron: string): string => (squadron === '' ? name : `${name} · ${squadron}`);

/**
 * Plays with others: sends the local ship and its shots, and draws everyone
 * else a moment in the past, their shots included, so both line up.
 */
export class NetPlay {
  status: NetStatus = 'connecting';
  /** How many times the server welcomed this page: one per connection. */
  welcomes = 0;
  playerId: string | undefined;
  private readonly options: NetPlayOptions;
  private readonly connection: Connection;
  private readonly remotes = new Map<string, Remote>();
  private readonly enemies = new Map<number, Enemy>();
  /** The Support Ships' repair lines (#184), redrawn every frame. */
  private readonly repairGraphics: Phaser.GameObjects.Graphics;
  private readonly derelicts = new Map<number, { view: DerelictView; state: DerelictState }>();
  /** Derelicts gone from the snapshots, teleporting away (#190). */
  private readonly departing = new Set<DerelictView>();
  /** Derelicts seen to start teleporting away (#190). */
  teleports = 0;
  /** Raiding Dreadnoughts that left (#223), teleporting out once gone from the snapshots, and those doing it. */
  private readonly raidersLeaving = new Set<number>();
  private readonly departingRaiders = new Set<EnemyView>();
  /** Derelicts this player rescued (#52). */
  rescues = 0;
  /** The respawns beside a squadmate this player has left, as the server last said (#433). */
  respawnCharges = 0;
  /** The ships saved with this player's ship next to them, and the respawns beside a squadmate, for the hints (#606). */
  shipsSaved = 0;
  /** The respawn charges this page earned, each by saving a ship, for the hints (#606). */
  chargesEarned = 0;
  respawnsBeside = 0;
  /** Whether the last count the server sent was a charge earned, which the rescue's notice names. */
  private chargeEarned = false;
  /** Every notice said, for the E2E specs. */
  readonly notices: NoticeLog = { said: 0, recent: [] };
  /** The world event running, as the server last said (#102). */
  worldEvent: WorldEvent | undefined;
  private readonly attackReminder = new AttackReminder();
  private readonly eventAnnouncer = new EventAnnouncer();
  private readonly raidAnnouncer = new RaidAnnouncer();
  /** The last sector cleared and the part it gave this player, for the E2E tests (#101). */
  lastClear: { sector: string; reward: string | undefined } | undefined;
  /** Announcements waiting for the middle of the screen, oldest first (#101). */
  readonly banners: string[][] = [];
  /** The cleared sectors, by name (#99). */
  readonly clearedSectors = new Set<string>();
  /** The game map's name ("frontier"), for the full map's title (#100). */
  mapName = '';
  /** Which sectors are open (#123), and a count that moves on every change, for redrawing. */
  frontier: Frontier = ALL_OPEN;
  frontierVersion = 0;
  /** The season's result once it's won (#156), and whether the victory screen should open for it. */
  seasonResult: SeasonResult | undefined;
  /** The season so far (#167): everyone's stats, when the season started, and a count that moves on every change. */
  standings: PlayerStatsRow[] = [];
  seasonStarted = 0;
  standingsVersion = 0;
  private readonly kills = new SeasonKills();
  private victoryPending = false;
  private enemyVolleys = new TimedQueue<EnemyVolley>(20);
  private enemyWarnings = new TimedQueue<{ enemyId: number; warnTicks: number }>(20);
  private destructions = new TimedQueue<EnemyDestroyed>(20);
  private shotEnds = new TimedQueue<ShotEnd>(20);
  /** Dropped parts, shown with the explosion of the enemy that dropped them (#232). */
  private pickupDrops = new TimedQueue<Pickup>(20);
  /** The parts ships dropped as they went down, from the moment the server says so until they are gone (#413). */
  private readonly dropped = new Map<number, DroppedPart>();
  private latestSnapshot = 0;
  private tickRate = 20;
  /** The last enemies that left the page, oldest first (#231). */
  private readonly gone: EnemyGone[] = [];
  /** Enemies this player shot down, and enemy bullets that hit this ship. */
  enemiesDestroyed = 0;
  lastEnemyDestroyed: number | undefined;
  hitsTaken = 0;
  /** Rams the local ship made or took. */
  rams = 0;
  private readonly bumpKeys = new Map<string, number>();
  /** The squadrons as the server last listed them, and the player's own, "" before choosing. */
  squadrons: Squadrons | undefined;
  squadron = '';
  /** A move to another squadron asked for and not yet answered (#45). */
  private moving: Pick<Move, 'started'> | undefined;
  private notice: Notice | undefined;
  /** The parts this player owns, at their tiers (#77); the server's word. */
  unlocks: Map<PartId, number> = defaultUnlocks();
  /** Parts this player came to own, a new part each, until the scene takes them for their callouts (#410). */
  readonly newParts: PartId[] = [];
  /** Parts this player took by flying over them (#410). */
  partsCollected = 0;
  /** Shots and rams the hull took while the shield had a whole charge, from a side it doesn't cover (#410). */
  hullHitsPastShield = 0;
  /** The player's name, for their own notices. */
  private name = '';
  /** Whether the server is for development, where 1/2/3 fit any part (#78). */
  development = false;
  /** Pickups this ship reported flying over, until it leaves them; a regrade forgets the dropped parts, to report them again (#413). */
  private readonly collecting = new Set<number>();
  private timeline = new Timeline(20);
  private shots = new TimedQueue<RemoteShotItem>(20);
  private spawned = false;

  constructor(options: NetPlayOptions) {
    this.options = options;
    this.repairGraphics = options.scene.add.graphics();
    // Under the ships, so a line runs up to a hull rather than across it.
    options.ships.addAt(this.repairGraphics, 0);
    this.connection = new Connection({
      url: options.url,
      token: options.token,
      format: options.format,
      early: options.early,
      received: () => {
        options.stutters.mark('messages');
      },
      events: {
        welcome: (welcome) => {
          this.welcome(welcome);
        },
        snapshot: (snapshot) => {
          this.snapshot(snapshot);
        },
        shot: (remote) => {
          const shot = remote.shot;
          const shooter = this.remotes.get(remote.playerId);
          if (shot === undefined || shooter === undefined) {
            return;
          }
          shooter.shotsSeen++;
          this.shots.add(remote.tick, {
            from: remote.playerId,
            id: shot.id,
            shot: { weapon: fromWeapon(shot.weapon), muzzle: shot.muzzle, x: shot.x, y: shot.y, angle: shot.angle },
          });
        },
        left: (playerId) => {
          this.keepDroppedSquadron(playerId);
          this.remove(playerId);
        },
        full: () => {
          this.status = 'full';
        },
        unknownToken: () => {
          options.onUnknownToken();
        },
        replaced: () => {
          this.status = 'elsewhere';
          options.squadronScreen.hide();
          options.onReplaced();
        },
        disconnected: () => {
          if (this.status !== 'full') {
            this.status = 'offline';
          }
          for (const id of [...this.remotes.keys()]) {
            this.remove(id);
          }
          for (const [id, enemy] of this.enemies) {
            enemy.view.destroy(false);
            this.enemies.delete(id);
          }
          this.syncDerelicts([], 0);
          this.resetTimeline(this.tickRate);
          options.pickups.clear();
          this.collecting.clear();
          options.sim.projectiles.clear('remote');
          options.sim.projectiles.clear('enemy');
        },
        enemyFired: (fired) => {
          this.enemyFired(fired);
        },
        enemyDestroyed: (destroyed) => {
          // On arrival: a Standings that counts it can come before the explosion plays.
          this.kills.destroyed(destroyed.enemyId, destroyed.byPlayerId, this.playerId);
          const enemy = this.enemies.get(destroyed.enemyId);
          if (enemy !== undefined) {
            enemy.destroyedAt = destroyed.tick;
          }
          this.destructions.add(destroyed.tick, destroyed);
        },
        shotEnded: (ended) => {
          this.shotEnds.add(ended.tick, { owner: ended.playerId, shotId: ended.shotId, shard: ended.shard });
        },
        squadrons: (list) => {
          this.squadrons = list;
          this.forgetGoneSquadrons(list);
          if (options.squadronScreen.open) {
            options.squadronScreen.update(list);
          }
        },
        squadronJoined: (joined) => {
          this.squadronJoined(joined);
        },
        squadronRefused: (reason) => {
          this.moving = undefined;
          options.squadronScreen.showError(reason);
        },
        pickupDropped: (dropped) => {
          const pickup = fromPickup(dropped);
          if (pickup !== undefined) {
            this.pickupDrops.add(dropped.tick, pickup);
            this.droppedPart(pickup);
          }
        },
        sectorCleared: (cleared) => {
          this.sectorCleared(cleared);
        },
        eventStarted: (started) => {
          this.worldEvent = started.event;
          const banner = started.event === undefined ? undefined : this.eventAnnouncer.started(started.event, started.ongoing);
          if (banner !== undefined) {
            this.banners.push(banner);
          }
        },
        frontier: (frontier) => {
          this.setFrontier(frontier);
        },
        bossFell: (fell) => {
          this.bossFell(fromEnemyKind(fell.kind), fromEnemyFaction(fell.faction), fell.gains);
        },
        seasonWon: (won) => {
          this.seasonWon(won, true);
        },
        standings: (standings) => {
          this.setStandings(standings);
        },
        raidWarned: (warned) => {
          const banner = this.raidAnnouncer.warned(fromEnemyFaction(warned.faction), warned.sector, warned.tick);
          if (banner !== undefined) {
            this.banners.push(banner);
            this.options.audio.raidWarned();
          }
        },
        raidEnded: (ended) => {
          this.raidEnded(ended);
        },
        respawnCharges: (charges) => {
          // Only a rescue adds one, and the server sends it just before the rescue.
          this.chargeEarned = charges > this.respawnCharges;
          if (this.chargeEarned) {
            this.chargesEarned++;
          }
          this.respawnCharges = charges;
        },
        eventEnded: (ended) => {
          this.worldEvent = undefined;
          const event = ended.event;
          if (event === undefined) {
            return;
          }
          if (event.kind === WorldEventKind.ATTACK && !ended.won) {
            this.clearedSectors.delete(event.sector);
          }
          const banner = this.eventAnnouncer.ended(event, ended.won);
          if (banner !== undefined) {
            this.banners.push(banner);
          }
        },
        captainSpoke: (spoke) => {
          options.onCaptain(spoke);
        },
        derelictRescued: (rescued) => {
          const name = rescued.playerId === this.playerId ? this.name : (this.remotes.get(rescued.playerId)?.name ?? 'a squadmate');
          this.say(rescueNotice(name, this.chargeEarned ? this.respawnCharges : undefined));
          this.chargeEarned = false;
          if (savedBeside(this.options.sim.ship, this.options.sim.downed, this.derelicts.get(rescued.derelictId)?.state)) {
            this.shipsSaved++;
          }
          if (rescued.playerId === this.playerId) {
            this.rescues++;
          }
        },
        pickupTaken: (taken) => {
          this.pickupTaken(taken);
        },
      },
    });
  }

  start(): void {
    this.connection.start();
  }

  /** Takes the game back from the tab that took over, which then waits in turn. */
  playHere(): void {
    if (this.status !== 'elsewhere') {
      return;
    }
    this.status = 'connecting';
    this.connection.start();
  }

  stop(): void {
    this.connection.stop();
    for (const view of this.departing) {
      view.destroy();
    }
    this.departing.clear();
    for (const view of this.departingRaiders) {
      view.destroy();
    }
    this.departingRaiders.clear();
    this.raidersLeaving.clear();
  }

  /** How many other ships and enemies this client has, for the debug report (#481). */
  get counts(): { others: number; enemies: number } {
    return { others: this.remotes.size, enemies: this.enemies.size };
  }

  /** Other players, for the HUD and the E2E tests. */
  get others(): RemoteDebug[] {
    return [...this.remotes.entries()].map(([id, r]) => ({
      id,
      name: r.name,
      color: r.color,
      x: r.view.root.x,
      y: r.view.root.y,
      shotsSeen: r.shotsSeen,
    }));
  }

  /** The other players' hull and shield as last drawn, in the order this client met them, for their cards (#526). */
  get vitals(): PlayerVitals[] {
    return [...this.remotes.entries()].flatMap(([id, r]) => {
      const ship = r.drawn;

      return ship === undefined
        ? []
        : [
            {
              id,
              name: r.name,
              color: r.color,
              squadron: r.squadron,
              damage: ship.damage,
              shield: ship.shield,
              strength: SHIELD_STATS[ship.loadout.shield].strength,
              revive: ship.revive,
            },
          ];
    });
  }

  /** How far in the past the others were last drawn, in ticks (#232). */
  get delayTicks(): number {
    return this.timeline.delay;
  }

  /** The delay the timeline heads for, from how late snapshots arrive (#232). */
  get targetDelayTicks(): number {
    return this.timeline.target;
  }

  /** The latest notice for the HUD, while it lasts. */
  get noticeText(): string | undefined {
    return noticeAt(this.notice, now());
  }

  /** The player's squadron as the server last listed it. */
  get squadronInfo(): SquadronInfo | undefined {
    return this.squadrons?.squadrons.find((s) => s.name === this.squadron);
  }

  /** The HUD's line for the world event running, counting down (#102). */
  eventLine(nowMs: number): string {
    const tick = this.timeline.serverTick(nowMs);

    return tick === undefined ? '' : eventLine(this.worldEvent, tick, this.tickRate);
  }

  /** The sector under attack (#102), undefined while none is. */
  get attackSector(): string | undefined {
    return this.worldEvent?.kind === WorldEventKind.ATTACK ? this.worldEvent.sector : undefined;
  }

  /** Whether the squadron's mission is to defend the sector under attack (#409). */
  private get defending(): boolean {
    return this.attackSector !== undefined && this.attackSector === this.mission;
  }

  /**
   * The world event whose arrow shows: none while the wait after the join
   * holds it back (#606, decision 8), unless this page told of it, as the
   * news of a mission to defend it does; it stays if the mission changes.
   */
  get shownEvent(): WorldEvent | undefined {
    return this.eventAnnouncer.shown(this.worldEvent);
  }

  /**
   * Counts ms of play toward the end of the wait after the join, and then
   * queues the news of the event running, unless the mission's own news
   * says it already (#606, decision 13). Call it only while the game shows.
   */
  play(ms: number): void {
    const banner = this.eventAnnouncer.step(ms, this.worldEvent, this.defending);
    if (banner !== undefined) {
      this.banners.push(banner);
    }
  }

  /**
   * The news of mission, the squadron's new one. A mission to defend the
   * attack running tells of it, so its arrow shows, and its end and its last
   * minute are news, even during the wait after the join (#606, decision 13).
   */
  missionNews(mission: string): string[] {
    const defend = mission === this.attackSector;
    if (defend && this.worldEvent !== undefined) {
      this.eventAnnouncer.told(this.worldEvent);
    }

    return missionBanner(mission, defend);
  }

  /** The player's squadron's mission (#101), undefined without one. */
  get mission(): string | undefined {
    const mission = this.squadronInfo?.mission;

    return mission === undefined || mission === '' ? undefined : mission;
  }

  /** Takes the parts the fall gave this player, and announces it (#125). */
  private bossFell(kind: EnemyKind, faction: EnemyFaction, gains: readonly PickupGain[]): void {
    this.banners.push(bossFellBanner(kind, faction, this.takeGains(gains)));
  }

  /** Announces a raid's end, takes the parts it gave this player, and lets its Dreadnought teleport out (#223). */
  private raidEnded(ended: RaidEnded): void {
    if (ended.enemyId === 0) {
      return;
    }
    this.raidersLeaving.add(ended.enemyId);
    const reward = this.takeGains(ended.gains);
    this.banners.push(raidEndedBanner(fromEnemyFaction(ended.faction), ended.drivenOff, reward));
  }

  /** Takes this player's part among gains, if any, and returns its label. */
  private takeGains(gains: readonly PickupGain[]): string | undefined {
    let reward: string | undefined;
    for (const gain of gains) {
      const part = fromPart(gain.unlock?.part);
      if (gain.playerId === this.playerId && part !== undefined) {
        const tier = tierOf(gain.unlock?.tier);
        this.gain(part, tier);
        reward = partLabel(part, tier);
      }
    }
    if (reward !== undefined) {
      this.regradePickups();
      this.refit();
    }

    return reward;
  }

  /** Takes the server's frontier, and hands it to the sim so the ship stays out of closed sectors (#123). */
  private setFrontier(message: { openRings: number; opened: readonly string[] }): void {
    const closed = ringsClosedBanner(this.frontier.openRings, message.openRings);
    if (closed !== undefined) {
      this.banners.push(closed);
    }
    this.frontier = { openRings: message.openRings, opened: new Set(message.opened) };
    this.frontierVersion++;
    this.options.sim.setFrontier(message.openRings, message.opened);
  }

  /** What the maps show (#100), with the local ship at you. */
  mapState(you: { x: number; y: number }): MapState {
    return {
      cleared: this.clearedSectors,
      frontier: this.frontier,
      frigates: this.bosses.filter((b) => b.kind === 'frigate'),
      dreadnoughts: this.bosses.filter((b) => b.kind === 'dreadnought'),
      battlecruisers: this.bosses.filter((b) => b.kind === 'battlecruiser'),
      missions: (this.squadrons?.squadrons ?? []).flatMap((s) =>
        s.mission === '' ? [] : [{ squadron: s.name, sector: s.mission, own: s.name === this.squadron }],
      ),
      attack: this.attackSector,
      you,
      squadmates: [...this.remotes.values()]
        .filter((r) => this.isSquadmate(r))
        .map((r) => ({ x: r.view.root.x, y: r.view.root.y, color: r.color })),
      dropped: [...this.dropped.values()].flatMap((d) => {
        const color = tierColor(d.dropped.tier);

        return color === undefined || !this.canSave(d.dropped) ? [] : [{ x: d.x, y: d.y, color }];
      }),
    };
  }

  /** Sends the squadron to another sector, picked on the full map (#100). */
  pickMission(sector: string): void {
    this.connection.sendPickMission(sector);
  }

  /**
   * Keeps the season's result, and opens the victory screen for it: always
   * at the fall, and for a joiner only the first time this browser sees
   * that season (#156, decision 10).
   */
  private seasonWon(won: SeasonWon, always: boolean): void {
    const result = fromSeasonWon(won);
    this.seasonResult = result;
    if (always || loadSeenSeason() !== result.season) {
      this.victoryPending = true;
      saveSeenSeason(result.season);
    }
  }

  /** Keeps the season so far (#167). */
  private setStandings(standings: Standings): void {
    this.standings = standings.players.map(fromPlayerStats);
    this.seasonStarted = Number(standings.season);
    this.standingsVersion++;
    this.kills.standings(this.standings, this.playerId);
  }

  /** Your kills this season, for the gauge (#525). */
  get seasonKills(): number {
    return this.kills.count;
  }

  /** Whether the victory screen should open now; asking clears it. */
  takeVictory(): boolean {
    const pending = this.victoryPending;
    this.victoryPending = false;

    return pending;
  }

  /** On a development server, asks for the season's result as if it were won now (#156). */
  devSeasonWon(): void {
    if (this.development) {
      this.connection.sendDevSeasonWon();
    }
  }

  /** On a development server, raises the fitted weapon a tier, to try dropping a part as the ship goes down (#413). */
  devRaiseWeapon(): void {
    if (this.development) {
      this.connection.sendDevRaiseWeapon();
    }
  }

  /** On a development server, sends a Dreadnought raiding the sector the ship is in, if it's hostile (#223). */
  devStartRaid(): void {
    if (this.development) {
      this.connection.sendDevStartRaid();
    }
  }

  /** On a development server, starts an attack on the sector the ship is in, if it's cleared (#102), lasting seconds or the usual time for 0 (#411). */
  devStartAttack(seconds = 0): void {
    const { x, y } = this.options.sim.ship;
    const sector = sectorName(x, y);
    if (this.development && sector !== undefined) {
      this.connection.sendDevStartAttack(sector, seconds);
    }
  }

  /** Sends the ship's state now, so the server has a just-fitted loadout (#110). */
  sendStateNow(): void {
    this.connection.sendStateNow(this.options.sim.ship);
  }

  /** Tells the server our ship respawned beside a squadmate, using a respawn charge, counted here until it answers (#433). */
  respawnedBeside(): void {
    this.respawnsBeside++;
    this.respawnCharges = Math.max(0, this.respawnCharges - 1);
    this.connection.sendRespawnBeside();
  }

  /** The derelicts waiting to be rescued, for the hints (#606) and the E2E tests (#52). */
  get derelictList(): DerelictDebug[] {
    return [...this.derelicts.entries()].map(([id, d]) => ({
      id,
      x: d.view.x,
      y: d.view.y,
      rescue: d.state.rescue,
      held: d.state.held,
    }));
  }

  /** Derelicts still teleporting away, for the E2E tests (#190). */
  get departingCount(): number {
    return this.departing.size;
  }

  /**
   * Draws the snapshot's derelicts and drops the ones no longer in it; one
   * whose guards just left is announced, unless the news of its call is held
   * back (#606). One gone from a later
   * snapshot was rescued or ran out of time, and teleports away either way
   * (#190); a disconnect, at tick 0, drops them at once.
   */
  private syncDerelicts(states: readonly DerelictState[], tick: number): void {
    const seen = new Set<number>();
    for (const state of states) {
      seen.add(state.derelictId);
      const label = state.held
        ? heldLabel(holders(state.x, state.y, [...this.enemies.values()].map((e) => e.view)))
        : derelictLabel(state.goneTick, tick, this.tickRate);
      let drawn = this.derelicts.get(state.derelictId);
      if (drawn === undefined) {
        const { scene, ships } = this.options;
        drawn = { view: new DerelictView(scene, ships, state.x, state.y, state.angle, label, this.options.labelResolution()), state };
        this.derelicts.set(state.derelictId, drawn);
      } else if (guardsGone(drawn.state.held, state.held) && this.eventAnnouncer.mayTellFreed(this.worldEvent, state.goneTick)) {
        this.say('The guards are gone');
      }
      drawn.state = state;
      drawn.view.place(state.x, state.y);
      drawn.view.update(label, state.held, state.rescue);
    }
    for (const [id, drawn] of this.derelicts) {
      if (!seen.has(id)) {
        this.derelicts.delete(id);
        if (tick > 0) {
          drawn.view.teleport(now() / 1000);
          this.departing.add(drawn.view);
          this.teleports++;
          const ship = this.options.sim.ship;
          if (Math.hypot(drawn.state.x - ship.x, drawn.state.y - ship.y) <= TELEPORT_SOUND_RANGE) {
            this.options.audio.teleported();
          }
        } else {
          drawn.view.destroy();
        }
      }
    }
  }

  /** The bosses as drawn, with their health (#89). */
  get bosses(): DrawnBoss[] {
    return [...this.enemies.values()].flatMap((e) =>
      e.health === undefined ? [] : [{ kind: e.view.kind, faction: e.view.faction, x: e.view.x, y: e.view.y, ...e.health }],
    );
  }

  /** Enemies as drawn, for the E2E tests. */
  get enemyList(): EnemyDebug[] {
    return [...this.enemies.entries()].map(([id, e]) => ({
      id,
      kind: e.view.kind,
      faction: e.view.faction,
      x: e.view.x,
      y: e.view.y,
      repairing: e.repairing,
      texture: e.view.texture,
    }));
  }

  /** The last enemies that left the page, oldest first, for the E2E tests (#231). */
  get enemiesGone(): EnemyGone[] {
    return this.gone.map((g) => ({ ...g }));
  }

  private noteGone(id: number, exploded: boolean): void {
    this.gone.push({ id, exploded });
    if (this.gone.length > ENEMIES_GONE_KEPT) {
      this.gone.shift();
    }
  }

  /**
   * Once a frame: send the local ship, draw the others and the enemies, spawn
   * their shots, and test hits. Returns where hits landed.
   */
  update(events: FrameEvents): NetFrame {
    const frame: NetFrame = { enemyHits: [], hitsOnMe: [], bossFalls: 0 };
    const nowMs = now();
    const seconds = nowMs / 1000;
    this.connection.sendState(this.options.sim.ship, nowMs);
    for (const shot of events.shots) {
      this.connection.sendShot(shot);
    }
    for (const view of this.departing) {
      if (view.step(seconds)) {
        view.destroy();
        this.departing.delete(view);
      }
    }
    for (const view of this.departingRaiders) {
      if (view.step(seconds)) {
        view.destroy();
        this.departingRaiders.delete(view);
      }
    }

    const serverTick = this.timeline.serverTick(nowMs);
    const renderTick = this.timeline.renderTick(nowMs);
    if (serverTick === undefined || renderTick === undefined) {
      return frame;
    }
    // Its last minute is no news to a player who hasn't heard of it yet.
    const reminder = this.eventAnnouncer.mayShow(this.worldEvent) ? this.attackReminder.check(this.worldEvent, serverTick, this.tickRate) : undefined;
    if (reminder !== undefined) {
      this.banners.push(reminder);
    }
    for (const { item: pickup } of this.pickupDrops.due(renderTick)) {
      this.options.pickups.add(pickup, this.viewer);
    }
    this.options.pickups.update(serverTick, this.tickRate, nowMs);
    this.expireDropped(serverTick);
    this.collect();

    for (const remote of this.remotes.values()) {
      this.options.stutters.beyond(remote.buffer.beyond(renderTick));
      const ship = remote.buffer.draw(renderTick);
      remote.drawn = ship;
      if (ship === undefined) {
        continue;
      }
      if (ship.loadout.weapon !== remote.weapon) {
        remote.weapon = ship.loadout.weapon;
        remote.animator = new WeaponAnimator(weaponTiming(remote.weapon));
      }
      remote.view.setLoadout(ship.loadout);
      remote.view.setLabelPart(partLabel(ship.loadout.weapon, ship.loadout.weaponTier), tierCss(ship.loadout.weaponTier), this.options.labelResolution());
      remote.view.setDamage(ship.damage);
      remote.view.setShield(ship.shield);
      remote.view.setDown(ship.damage >= MAX_DAMAGE, ship.revive, this.options.labelResolution());
      remote.view.setThrusting(ship.thrusting);
      remote.view.place(ship.x, ship.y, ship.angle);
      remote.view.weapon.setFrame(remote.animator.frame(seconds));
    }

    const volleys = new Set<string>();
    for (const { item: due, ageSeconds } of this.shots.due(renderTick)) {
      this.options.sim.projectiles.spawn(
        { kind: due.shot.weapon, x: due.shot.x, y: due.shot.y, angle: due.shot.angle },
        { ageSeconds, faction: 'remote', owner: due.from, shotId: due.id },
      );
      // Weapons that fire every muzzle at once (the zapper) get one sound per volley.
      const volley = WEAPON_STATS[due.shot.weapon].alternate ? undefined : `${due.from}:${due.shot.weapon}`;
      if (volley === undefined || !volleys.has(volley)) {
        this.options.audio.remoteShot(due.shot.weapon);
      }
      if (volley !== undefined) {
        volleys.add(volley);
      }
      const shooter = this.remotes.get(due.from);
      if (shooter !== undefined) {
        const stats = WEAPON_STATS[due.shot.weapon];
        shooter.animator.release(seconds, stats.alternate ? due.shot.muzzle : 0, stats.alternate ? stats.muzzles.length : 1);
      }
    }
    const { sim } = this.options;
    for (const { item: ended } of this.shotEnds.due(renderTick)) {
      const p = sim.projectiles.end(ended.owner, ended.shotId, ended.shard);
      if (p?.kind === 'bigSpaceGun') {
        sim.burst(p.kind, 'remote', p.x, p.y, p.shotId, ended.owner, p.slot);
      }
    }
    // Others' big space gun balls that ran out burst where they are, as on their screens.
    for (const e of events.expired) {
      if (e.faction === 'remote' && e.kind === 'bigSpaceGun') {
        sim.burst(e.kind, 'remote', e.x, e.y, e.shotId, e.owner);
      }
    }

    this.drawEnemies(renderTick, frame);
    // Rockets seek among the enemies as drawn: ours for real, the others' for the picture (#72).
    const stepSeconds = events.ticks * TICK_SECONDS;
    sim.steer('own', stepSeconds, this.enemyTargets());
    sim.steer('remote', stepSeconds, this.enemyTargets());
    this.bump(frame);
    this.testHits(frame, stepSeconds);

    return frame;
  }

  /**
   * Everyone flies in a squadron: with squadrons to choose from the player
   * picks on the join screen, and with none they start their own.
   */
  private pickSquadron(list: Squadrons | undefined): void {
    if (list === undefined || squadronChoices(list).choices.length === 0) {
      this.connection.sendChooseSquadron('');

      return;
    }
    this.options.squadronScreen.show(list, loadLastSquadron(), (name) => {
      this.connection.sendChooseSquadron(name);
    });
  }

  /** Whether the player is online in a squadron, so C can move them to another (#45). */
  get canSwitchSquadron(): boolean {
    return this.status === 'online' && this.squadron !== '' && this.squadrons !== undefined;
  }

  /**
   * Reopens the join screen in the player's squadron, to move to another
   * (#45); false when there's no squadron to move from.
   */
  openSquadrons(): boolean {
    const list = this.squadrons;
    if (!this.canSwitchSquadron || list === undefined) {
      return false;
    }
    this.options.squadronScreen.show(
      list,
      this.squadron,
      (name) => {
        this.moving = { started: name === '' };
        this.connection.sendChooseSquadron(name);
      },
      this.squadron,
    );

    return true;
  }

  /** In a squadron now; a move says so. */
  private squadronJoined(joined: SquadronJoined): void {
    this.options.squadronScreen.hide();
    if (this.moving !== undefined && joined.name !== this.squadron) {
      this.say(moveNotice({ ...this.moving, name: joined.name }));
    }
    this.moving = undefined;
    this.squadron = joined.name;
    saveLastSquadron(joined.name);
    this.regradePickups();
  }

  /** Shows a notice in the HUD for a few seconds. */
  say(text: string): void {
    this.notice = startNotice(text, now());
    logNotice(this.notices, text);
  }

  private drawEnemies(renderTick: number, frame: NetFrame): void {
    for (const enemy of this.enemies.values()) {
      if (enemy.destroyedAt === undefined && enemy.lastSeen === this.latestSnapshot) {
        this.options.stutters.beyond(enemy.buffer.beyond(renderTick));
      }
      const pose = enemy.buffer.draw(renderTick);
      enemy.drawn = enemy.destroyedAt === undefined ? pose : undefined;
      if (pose !== undefined) {
        enemy.view.place(pose.x, pose.y, pose.angle);
      }
    }
    const g = this.repairGraphics.clear().lineStyle(REPAIR_LINE_WIDTH, REPAIR_LINE_COLOR, REPAIR_LINE_ALPHA);
    for (const line of repairLines(this.enemies)) {
      g.lineBetween(line.fromX, line.fromY, line.toX, line.toY);
    }
    for (const { item } of this.enemyWarnings.due(renderTick)) {
      this.enemies.get(item.enemyId)?.view.warn((item.warnTicks * 1000) / this.tickRate);
    }
    for (const { item: volley, ageSeconds } of this.enemyVolleys.due(renderTick)) {
      this.fireVolley(volley, ageSeconds);
    }
    for (const { item: destroyed } of this.destructions.due(renderTick)) {
      this.destroyEnemy(destroyed, frame);
    }
    // Missing from a newer snapshot and passed on the timeline: it despawned.
    // One shot down waits for its destruction instead: the hub applies a hit
    // between ticks, so the next snapshot already lacks the enemy.
    for (const [id, enemy] of this.enemies) {
      if (enemy.destroyedAt === undefined && enemy.lastSeen < this.latestSnapshot && enemy.lastSeen < renderTick) {
        this.enemies.delete(id);
        this.noteGone(id, false);
        if (this.raidersLeaving.delete(id)) {
          this.raiderLeaves(enemy.view);
        } else {
          enemy.view.destroy(false);
        }
      }
    }
  }

  /** A raiding Dreadnought gone from the snapshots teleports out (#223), heard near the ship. */
  private raiderLeaves(view: EnemyView): void {
    view.teleport(now() / 1000, TELEPORT_DREADNOUGHT_SIZE);
    this.departingRaiders.add(view);
    const ship = this.options.sim.ship;
    if (Math.hypot(view.x - ship.x, view.y - ship.y) <= TELEPORT_SOUND_RANGE * TELEPORT_DREADNOUGHT_SIZE) {
      this.options.audio.teleported();
    }
  }

  /** The enemies as drawn, as targets for hits and seeking shots. */
  private enemyTargets(): Target<number>[] {
    return [...this.enemies.entries()].map(([id, e]) => ({ id, x: e.view.x, y: e.view.y, radius: ENEMY_RADIUS[e.view.faction][e.view.kind] }));
  }

  /** Where the other ships are and the hits they took, as drawn, for the hints (#606). */
  get friendShips(): { id: string; x: number; y: number; damage: number }[] {
    return [...this.remotes.entries()].flatMap(([id, r]) => (r.drawn === undefined ? [] : [{ id, x: r.drawn.x, y: r.drawn.y, damage: r.drawn.damage }]));
  }

  /** Whether another player of this player's squadron is online, up or down. */
  get squadmateOnline(): boolean {
    return [...this.remotes.values()].some((r) => this.isSquadmate(r));
  }

  /** How far the nearest squadmate that is up is; Infinity for none. */
  get squadmateDistance(): number {
    return this.nearestUp((r) => this.isSquadmate(r))?.distance ?? Infinity;
  }

  /** How far the nearest enemy still flying is from x, y, as last drawn; Infinity for none. */
  enemyDistance(x: number, y: number): number {
    let nearest = Infinity;
    for (const enemy of this.enemies.values()) {
      if (enemy.destroyedAt === undefined && enemy.drawn !== undefined) {
        nearest = Math.min(nearest, Math.hypot(enemy.drawn.x - x, enemy.drawn.y - y));
      }
    }

    return nearest;
  }

  /** How far the nearest friendly ship that is up is, for revives; Infinity for none. */
  get friendDistance(): number {
    return this.nearestUp(() => true)?.distance ?? Infinity;
  }

  /** The nearest squadmate that is up, by its label, for a respawn beside them (#47). */
  nearestSquadmate(): { x: number; y: number; name: string } | undefined {
    return this.nearestUp((r) => this.isSquadmate(r));
  }

  private isSquadmate(r: Remote): boolean {
    return this.squadron !== '' && r.squadron === this.squadron;
  }

  /** The nearest other ship that is up and which picks, as drawn, and how far it is. */
  private nearestUp(which: (r: Remote) => boolean): { x: number; y: number; name: string; distance: number } | undefined {
    const { ship } = this.options.sim;
    let best: { x: number; y: number; name: string; distance: number } | undefined;
    for (const r of this.remotes.values()) {
      const s = r.drawn;
      if (s === undefined || s.damage >= MAX_DAMAGE || !which(r)) {
        continue;
      }
      const distance = Math.hypot(s.x - ship.x, s.y - ship.y);
      if (best === undefined || distance < best.distance) {
        best = { x: s.x, y: s.y, name: r.name, distance };
      }
    }

    return best;
  }

  /**
   * The player's shots against enemies as drawn, reported to the server (the
   * design's trust model); enemy bullets against the local ship, which take
   * its shield or hull. Bullets that touch other ships end there, for the
   * picture only: the hub and their owners count that damage. Each projectile
   * is tested along the path it flew during the frame's stepSeconds, so low
   * frame rates don't skip hits.
   */
  private testHits(frame: NetFrame, stepSeconds: number): void {
    const targets = this.enemyTargets();
    const { sim } = this.options;
    // The player's own ship, then everyone else's as drawn.
    const { ship } = sim;
    // Bullets pass downed ships (#47).
    const ships: ShipTarget<number>[] = [];
    if (!sim.downed) {
      ships.push({ id: -1, x: ship.x, y: ship.y, angle: ship.angle, shield: ship.loadout.shield, charges: ship.shield });
    }
    for (const r of this.remotes.values()) {
      const s = r.drawn;
      if (s !== undefined && s.damage < MAX_DAMAGE) {
        ships.push({ id: ships.length, x: s.x, y: s.y, angle: s.angle, shield: s.loadout.shield, charges: s.shield });
      }
    }
    for (const { projectile: p, target, goesOn } of sim.hitScan('own', stepSeconds, targets)) {
      const damage = p.kind === 'shard' ? SHARD_DAMAGE : isWeapon(p.kind) ? WEAPON_STATS[p.kind].damage : 0;
      if (damage === 0) {
        continue;
      }
      this.connection.sendHit(target.id, p.shotId, damage, p.shard, goesOn);
      this.enemies.get(target.id)?.view.flash();
      frame.enemyHits.push({ x: p.x, y: p.y });
      if (p.kind === 'bigSpaceGun' && !goesOn) {
        sim.burst(p.kind, 'own', p.x, p.y, p.shotId, this.playerId ?? '', p.slot);
      }
    }
    for (const { projectile: p, ship: target, from } of sim.shipScan(stepSeconds, ships)) {
      if (target.id === -1) {
        this.hitsTaken++;
        const charges = sim.ship.shield;
        if (hullHitPastShield(sim.takeHit(from, p.kind), charges)) {
          this.hullHitsPastShield++;
        }
        frame.hitsOnMe.push({ x: p.x, y: p.y });
      } else {
        frame.enemyHits.push({ x: p.x, y: p.y });
      }
    }
  }

  /**
   * Pushes the local ship out of every ship and enemy as drawn. A ram costs
   * it a shield charge or hull step, and a rammed enemy takes RAM_DAMAGE,
   * reported like a shot's hit with no shot. The others' clients and the hub
   * bump their own ships.
   */
  private bump(frame: NetFrame): void {
    const { sim } = this.options;
    // A downed ship doesn't bump (#47).
    if (sim.downed) {
      return;
    }
    const bodies: BumpBody[] = [];
    const rammed: (number | undefined)[] = [];
    for (const [id, remote] of this.remotes) {
      const s = remote.drawn;
      if (s !== undefined && s.damage < MAX_DAMAGE) {
        const side = this.playerId !== undefined && this.playerId < id ? 1 : -1;
        // Friendly ships only push each other, never ram (#68, #112).
        bodies.push({ x: s.x, y: s.y, vx: s.vx, vy: s.vy, radius: SHIP_RADIUS, key: this.bumpKey(id), side, gentle: true });
        rammed.push(undefined);
      }
    }
    for (const [id, enemy] of this.enemies) {
      const e = enemy.drawn;
      if (e !== undefined) {
        const radius = ENEMY_RADIUS[enemy.view.faction][enemy.view.kind];
        // Enemy ids count up from 1, so negative keys never meet a player's.
        bodies.push({ x: e.x, y: e.y, vx: e.vx, vy: e.vy, radius, key: -id, side: 1 });
        rammed.push(id);
      }
    }
    let charges = sim.ship.shield;
    for (const { index, absorbed } of sim.bump(bodies)) {
      this.rams++;
      if (hullHitPastShield(absorbed, charges)) {
        this.hullHitsPastShield++;
      }
      charges -= absorbed ? 1 : 0;
      frame.hitsOnMe.push({ x: sim.ship.x, y: sim.ship.y });
      const enemyId = rammed[index];
      if (enemyId !== undefined) {
        this.connection.sendHit(enemyId, 0, RAM_DAMAGE);
        this.enemies.get(enemyId)?.view.flash();
      }
    }
  }

  /** A number naming another ship for the ram cooldown, the same for as long as the page runs. */
  private bumpKey(name: string): number {
    let key = this.bumpKeys.get(name);
    if (key === undefined) {
      key = this.bumpKeys.size + 1;
      this.bumpKeys.set(name, key);
    }

    return key;
  }

  /**
   * Spawns a volley's bullets from where the enemy is at its tick, unless it
   * was shot down first or is too far away to matter.
   */
  private fireVolley(volley: EnemyVolley, ageSeconds: number): void {
    const enemy = this.enemies.get(volley.enemyId);
    if (enemy === undefined || (enemy.destroyedAt !== undefined && enemy.destroyedAt < volley.tick)) {
      return;
    }
    const origin = enemy.buffer.sample(volley.tick) ?? volley;
    const ship = this.options.sim.ship;
    if (Math.hypot(origin.x - ship.x, origin.y - ship.y) > ENEMY_VOLLEY_RANGE) {
      return;
    }
    for (const bullet of this.options.sim.enemyPattern(volley.kind, volley.faction, origin.x, origin.y, volley.angle, volley.seed)) {
      this.options.sim.projectiles.spawn(bullet, { ageSeconds, faction: 'enemy', owner: String(volley.enemyId) });
    }
    this.options.audio.enemyShot();
  }

  private enemyFired(fired: EnemyFired): void {
    if (fired.warnTicks > 0) {
      this.enemyWarnings.add(fired.tick - fired.warnTicks, { enemyId: fired.enemyId, warnTicks: fired.warnTicks });
    }
    this.enemyVolleys.add(fired.tick, {
      enemyId: fired.enemyId,
      kind: fromEnemyKind(fired.kind),
      faction: fromEnemyFaction(fired.faction),
      tick: fired.tick,
      seed: fired.seed,
      angle: fired.angle,
      x: fired.x,
      y: fired.y,
    });
  }

  private destroyEnemy(destroyed: EnemyDestroyed, frame: NetFrame): void {
    const enemy = this.enemies.get(destroyed.enemyId);
    if (enemy === undefined) {
      return;
    }
    this.enemies.delete(destroyed.enemyId);
    this.noteGone(destroyed.enemyId, true);
    const ship = this.options.sim.ship;
    if (Math.hypot(enemy.view.x - ship.x, enemy.view.y - ship.y) <= ENEMY_SOUND_RANGE) {
      this.options.audio.enemyDestroyed();
    }
    if (bossFallShakes(fromEnemyKind(destroyed.kind), enemy.view.x, enemy.view.y, ship.x, ship.y)) {
      frame.bossFalls++;
    }
    enemy.view.destroy(true);
    if (destroyed.byPlayerId === this.playerId) {
      this.enemiesDestroyed++;
      this.lastEnemyDestroyed = destroyed.enemyId;
    }
  }

  private welcome(welcome: Welcome): void {
    // First, so an old page reloads even if the rest of a newer server's welcome trips it.
    this.options.onBuild(welcome.build);
    this.welcomes++;
    this.status = 'online';
    this.playerId = welcome.playerId;
    this.name = welcome.name;
    this.worldEvent = welcome.worldEvent;
    const joinBanner = this.eventAnnouncer.joined(welcome.worldEvent);
    if (joinBanner !== undefined) {
      this.banners.push(joinBanner);
    }
    this.mapName = welcome.mapName;
    this.respawnCharges = welcome.respawnCharges;
    this.chargeEarned = false;
    this.seasonResult = undefined;
    if (welcome.standings !== undefined) {
      this.setStandings(welcome.standings);
    }
    if (welcome.seasonWon !== undefined) {
      this.seasonWon(welcome.seasonWon, false);
    }
    if (welcome.frontier !== undefined) {
      this.setFrontier(welcome.frontier);
    }
    this.clearedSectors.clear();
    for (const sector of welcome.clearedSectors) {
      this.clearedSectors.add(sector);
    }
    this.unlocks = defaultUnlocks();
    for (const [part, tier] of fromUnlocks(welcome.unlocks)) {
      this.unlocks.set(part, tier);
    }
    this.refit();
    // The pickups are graded for the squadron this connection is in.
    this.squadrons = welcome.squadrons;
    this.squadron = welcome.squadron;
    this.options.pickups.clear();
    this.collecting.clear();
    this.dropped.clear();
    for (const dropped of welcome.pickups) {
      const pickup = fromPickup(dropped);
      if (pickup !== undefined) {
        this.options.pickups.add(pickup, this.viewer);
        // The welcome's unlocks already have its owner's tier lowered.
        if (pickup.dropped !== undefined) {
          this.dropped.set(pickup.id, { ...pickup, dropped: pickup.dropped });
        }
      }
    }
    this.development = welcome.development;
    this.moving = undefined;
    if (welcome.squadron === '') {
      this.pickSquadron(welcome.squadrons);
    }
    this.timeline = new Timeline(welcome.tickRate);
    this.tickRate = welcome.tickRate;
    this.resetTimeline(welcome.tickRate);
    this.timeline.snapshot(welcome.tick, now());
    this.options.stutters.reconnected();
    // A reconnect keeps the ship where it is; only the first join places it,
    // with the loadout the player last fitted at home (#78).
    if (!this.spawned) {
      this.spawned = true;
      this.options.sim.placeShip(welcome.spawnX, welcome.spawnY);
      if (welcome.loadout !== undefined) {
        this.options.sim.setLoadout(withTiers(fromLoadout(welcome.loadout), this.unlocks));
      }
    }
  }

  /** Reports each pickup the ship flies over once, until it leaves it (#77), or a regrade forgets a dropped part (#413). */
  private collect(): void {
    const ship = this.options.sim.ship;
    const near = ship.damage >= MAX_DAMAGE ? [] : this.options.pickups.near(ship.x, ship.y, PICKUP_REACH);
    const ids = new Set(near.map((p) => p.id));
    for (const id of this.collecting) {
      if (!ids.has(id)) {
        this.collecting.delete(id);
      }
    }
    for (const id of ids) {
      if (!this.collecting.has(id)) {
        this.collecting.add(id);
        this.connection.sendCollect(id);
      }
    }
  }

  /** A sector is cleared; the part it gave this player is theirs now (#101). */
  private sectorCleared(cleared: SectorCleared): void {
    this.clearedSectors.add(cleared.sector);
    const ours = cleared.sector === this.mission;
    let reward: string | undefined;
    let gained = '';
    for (const gain of cleared.gains) {
      const part = fromPart(gain.unlock?.part);
      if (gain.playerId !== this.playerId || part === undefined) {
        continue;
      }
      const tier = tierOf(gain.unlock?.tier);
      this.gain(part, tier);
      reward = partLabel(part, tier);
      gained = ` · ${reward}`;
    }
    this.say(`Sector ${cleared.sector} cleared${gained}`);
    this.lastClear = { sector: cleared.sector, reward };
    if (ours) {
      this.banners.push(missionCompleteBanner(cleared.sector, reward, missionStatsLine(cleared.mission.map(fromPlayerStats))));
    }
    this.regradePickups();
    this.refit();
  }

  /** A pickup is gone; the parts this player gained are theirs now. */
  private pickupTaken(taken: PickupTaken): void {
    this.pickupDrops.remove((p) => p.id === taken.id);
    this.options.pickups.remove(taken.id);
    this.collecting.delete(taken.id);
    if (taken.playerId === this.playerId) {
      this.partsCollected++;
    }
    const dropped = this.dropped.get(taken.id);
    this.dropped.delete(taken.id);
    const collector =
      taken.playerId === this.playerId ? this.name : (this.remotes.get(taken.playerId)?.name ?? 'a squadmate');
    for (const gain of taken.gains) {
      const part = fromPart(gain.unlock?.part);
      if (gain.playerId !== this.playerId || part === undefined) {
        continue;
      }
      const tier = tierOf(gain.unlock?.tier);
      this.gain(part, tier);
      if (dropped === undefined) {
        this.say(`${collector}: ${partLabel(part, tier)}`);
      }
    }
    if (dropped !== undefined) {
      this.broughtBack(dropped, taken);
    }
    this.regradePickups();
    this.refit();
  }

  /** Gives this player part at tier, noting a part they didn't own. */
  private gain(part: PartId, tier: number): void {
    if (gainOwn(this.unlocks, part, tier)) {
      this.newParts.push(part);
    }
  }

  /** A ship dropped a part as it went down (#413): its owner's part is a tier lower at once, and they read what to fetch. */
  private droppedPart(pickup: Pickup): void {
    const by = pickup.dropped;
    if (by === undefined) {
      return;
    }
    this.dropped.set(pickup.id, { ...pickup, dropped: by });
    if (by.owner !== this.playerId) {
      return;
    }
    dropOwn(this.unlocks, pickup.part, by.tier);
    this.regradePickups();
    this.refit();
    this.say(droppedNotice(pickup.part, by.tier, (pickup.goneTick - pickup.tick) / this.tickRate));
  }

  /** The owner and their squadmates read who brought a dropped part back (#413, decision 10). */
  private broughtBack(dropped: DroppedPart, taken: PickupTaken): void {
    const by = dropped.dropped;
    if (!this.canSave(by)) {
      return;
    }
    const gain = taken.gains.find((g) => g.playerId === by.owner);
    const tier = gain?.unlock === undefined ? by.tier : tierOf(gain.unlock.tier);
    const collector = { id: taken.playerId, name: this.remotes.get(taken.playerId)?.name ?? 'A squadmate' };
    this.say(savedNotice(dropped.part, tier, this.playerId ?? '', collector, { id: by.owner, name: by.name }));
  }

  /** Forgets the dropped parts whose time is up at tick; the owner reads the tier their part has now (#413). */
  private expireDropped(tick: number): void {
    for (const [id, d] of this.dropped) {
      if (tick < d.goneTick) {
        continue;
      }
      this.dropped.delete(id);
      if (d.dropped.owner === this.playerId) {
        this.say(lostNotice(d.part, this.unlocks.get(d.part) ?? 0));
      }
    }
  }

  /** Keeps the squadron of a player who left on the part their ship dropped, as the server does: its players can still bring it back (#413). */
  private keepDroppedSquadron(playerId: string): void {
    const squadron = this.remotes.get(playerId)?.squadron;
    // Leaving from no squadron keeps the one kept before, as the server does.
    if (squadron === undefined || squadron === '') {
      return;
    }
    for (const d of this.dropped.values()) {
      if (d.dropped.owner === playerId) {
        d.dropped.squadron = squadron;
      }
    }
    this.regradePickups();
  }

  /** Forgets an emptied squadron kept on the dropped parts, as the server does (#413, decision 5). */
  private forgetGoneSquadrons(list: Squadrons): void {
    const listed = list.squadrons.map((s) => s.name);
    if (forgetGoneSquadrons([...this.dropped.values()].map((d) => d.dropped), listed)) {
      this.regradePickups();
    }
  }

  /**
   * Redraws the pickups for this player. Who may take a dropped part can
   * change with it, so one the ship sits on is reported again: the server
   * may have refused it before (#413).
   */
  private regradePickups(): void {
    this.options.pickups.regrade(this.viewer);
    for (const id of reportAgain(this.collecting, (id) => this.dropped.has(id))) {
      this.collecting.delete(id);
    }
  }

  /** Whether this player can take a pickup: a kill's part, or a dropped part they can bring back (#410, #413). */
  canTake(pickup: Pickup): boolean {
    return canTake(pickup, (by) => this.canSave(by));
  }

  /** Whether this player can bring a dropped part back: it's theirs or a squadmate's (#413). */
  private canSave(by: DroppedBy): boolean {
    return canSave(by, this.playerId ?? '', this.squadron, this.remotes.get(by.owner)?.squadron);
  }

  /** How the pickups look to this player. */
  private get viewer(): PickupViewer {
    return {
      unlocks: this.unlocks,
      canSave: (by) => this.canSave(by),
      labelResolution: this.options.labelResolution(),
    };
  }

  /** Fits the ship's parts at the tiers this player owns them at. */
  private refit(): void {
    const sim = this.options.sim;
    const loadout = withTiers(sim.ship.loadout, this.unlocks);
    const l = sim.ship.loadout;
    if (loadout.weaponTier !== l.weaponTier || loadout.engineTier !== l.engineTier || loadout.shieldTier !== l.shieldTier) {
      sim.setLoadout(loadout);
    }
  }

  /** Drops everything waiting for the delayed timeline. */
  private resetTimeline(tickRate: number): void {
    this.shots = new TimedQueue<RemoteShotItem>(tickRate);
    this.enemyVolleys = new TimedQueue<EnemyVolley>(tickRate);
    this.enemyWarnings = new TimedQueue<{ enemyId: number; warnTicks: number }>(tickRate);
    this.destructions = new TimedQueue<EnemyDestroyed>(tickRate);
    this.shotEnds = new TimedQueue<ShotEnd>(tickRate);
    this.pickupDrops = new TimedQueue<Pickup>(tickRate);
  }

  private snapshot(snapshot: ReadSnapshot): void {
    const at = now();
    this.options.stutters.snapshot(at, 1000 / this.tickRate);
    this.timeline.snapshot(snapshot.tick, at);
    this.latestSnapshot = snapshot.tick;
    let added = false;
    for (const player of snapshot.players) {
      let remote = this.remotes.get(player.playerId);
      if (remote === undefined) {
        remote = this.add(player.playerId, player.name, player.color, player.squadron);
        added = true;
      }
      const moved = remote.squadron !== player.squadron;
      if (relabel(remote, player)) {
        if (moved) {
          this.regradePickups();
        }
        remote.view.setLabel(
          this.options.scene,
          this.options.ships,
          playerLabel(remote.name, remote.squadron),
          remote.color,
          this.options.labelResolution(),
        );
      }
      remote.buffer.push(snapshot.tick, player.ship);
    }
    if (added) {
      // A new ship's squadron can change who may take a dropped part, and how it looks (#413).
      this.regradePickups();
    }

    this.syncDerelicts(snapshot.derelicts, snapshot.tick);
    for (const state of snapshot.enemies) {
      let enemy = this.enemies.get(state.enemyId);
      if (enemy === undefined) {
        enemy = {
          view: new EnemyView(this.options.scene, this.options.ships, fromEnemyKind(state.kind), fromEnemyFaction(state.faction)),
          buffer: new StateBuffer<Pose>(this.tickRate),
          drawn: undefined,
          lastSeen: snapshot.tick,
          destroyedAt: undefined,
          health: undefined,
          repairing: 0,
        };
        this.enemies.set(state.enemyId, enemy);
      }
      enemy.lastSeen = snapshot.tick;
      enemy.repairing = state.repairing;
      if (state.maxHp > 0) {
        enemy.health = { hp: state.hp, maxHp: state.maxHp, shield: state.shield, raiding: state.leavesAt > 0, captain: state.captain };
        enemy.view.setShield(state.shield > 0);
      }
      enemy.buffer.push(snapshot.tick, { x: state.x, y: state.y, angle: state.angle, vx: state.vx, vy: state.vy });
    }
  }

  /** Another player's ship. */
  private add(id: string, name: string, color: number, squadron: string): Remote {
    const { scene, ships } = this.options;
    const view = new ShipView(scene, ships, 0, 0);
    view.setLabel(scene, ships, playerLabel(name, squadron), color, this.options.labelResolution());
    const remote: Remote = {
      view,
      buffer: new StateBuffer<RemoteShip>(this.tickRate),
      animator: new WeaponAnimator(weaponTiming('autoCannon')),
      weapon: 'autoCannon',
      name,
      color,
      squadron,
      drawn: undefined,
      shotsSeen: 0,
    };
    this.remotes.set(id, remote);

    return remote;
  }

  private remove(id: string): void {
    this.remotes.get(id)?.view.destroy();
    this.remotes.delete(id);
  }
}

/** A part a ship dropped as it went down, with whose it is (#413). */
type DroppedPart = Pickup & { dropped: DroppedBy };

/** A dropped pickup as drawn, or undefined for a part this client doesn't know. */
function fromPickup(dropped: PickupDropped): Pickup | undefined {
  const part = fromPart(dropped.part);
  if (part === undefined) {
    return undefined;
  }
  const pickup: Pickup = { id: dropped.id, part, x: dropped.x, y: dropped.y, tick: dropped.tick, goneTick: dropped.goneTick };
  const by = droppedBy(dropped);
  if (by !== undefined) {
    pickup.dropped = by;
  }

  return pickup;
}
