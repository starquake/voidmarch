import Phaser from 'phaser';

import type { Pose } from '../net/interpolation.ts';
import { ENEMY_FACTIONS, ENEMY_KINDS, ENEMY_RADIUS, type EnemyKind } from '../sim/enemies.ts';
import { bossBlasts, flashAt, launchPiece, pieceAt, pieceCount, ringAt, rotateOffset, screenWave, type Blast, type Hull, type Piece, type ScreenWave } from '../sim/explosions.ts';
import {
  BOSS_BLAST_POOL,
  BOSS_BLAST_SCALE,
  BOSS_CHAIN_S,
  BOSS_FLASH_COLOR,
  BOSS_FLASH_RADIUS,
  PIECE_POOL,
  PIECE_TINT,
  SHOCKWAVE_BAND,
  SHOCKWAVE_COLOR,
  LARGE_SHIPS,
  SHOCKWAVE_WIDTH,
  SHOCKWAVES_AT_ONCE,
} from '../sim/tuning.ts';
import { PIECE_FRAME_PREFIX, keys } from '../sprites.ts';
import type { EnemyView } from './enemyview.ts';
import type { Shockwave } from './shockwave.ts';

/** The flash's soft edge: discs of these shares of its radius, each adding an equal part of its alpha. */
const FLASH_STEPS = [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3];

interface PieceFrame {
  frame: string;
  dx: number;
  dy: number;
}

interface Flying {
  image: Phaser.GameObjects.Image;
  piece: Piece;
  start: number;
}

interface Wave {
  x: number;
  y: number;
  start: number;
}

/** A boss going out (#604, decision 5): its hull stays while small explosions run over it, then it bursts. */
interface Chain {
  view: EnemyView;
  kind: EnemyKind;
  hull: Hull;
  start: number;
  blasts: Blast[];
  bang: () => void;
}

/** What the E2E tests and the screenshots read: explosions with effects so far, and what's running now. */
export interface ExplosionsDebug {
  started: number;
  pieces: number;
  waves: number;
  flashes: number;
  chains: number;
}

/** The large ships are the bosses: each sends out a shockwave, after a chain. */
const isLarge = (kind: EnemyKind): boolean => LARGE_SHIPS.includes(kind);

/**
 * Livelier explosions (#604): pieces of the hull fly off, a large ship sends
 * out a shockwave, and a boss goes out in a chain of small explosions and a
 * flash. Every image and sprite is made here, at boot, and reused; with
 * Effects off, an enemy explodes as the pack draws it and nothing more.
 */
export class ExplosionsView {
  private readonly shockwave: Shockwave | undefined;
  private readonly cells = new Map<string, PieceFrame[]>();
  private readonly freePieces: Phaser.GameObjects.Image[];
  private readonly freeBlasts: Phaser.GameObjects.Sprite[];
  private readonly lines: Phaser.GameObjects.Graphics;
  private flying: Flying[] = [];
  private waves: Wave[] = [];
  private flashes: Wave[] = [];
  private chains: Chain[] = [];
  private enabled = true;
  /** Whether the bend draws regardless, so its shader is built in the first frame (#471). */
  private warming = true;
  private started = 0;

  constructor(scene: Phaser.Scene, layer: Phaser.GameObjects.Layer, shockwave: Shockwave | undefined) {
    this.shockwave = shockwave;
    for (const faction of ENEMY_FACTIONS) {
      for (const kind of ENEMY_KINDS) {
        const key = keys.enemyBase(faction, kind);
        if (scene.textures.exists(key)) {
          this.cells.set(key, pieceFrames(scene.textures.get(key)));
        }
      }
    }
    const anyBase = [...this.cells.keys()][0] ?? '__MISSING';
    this.freePieces = Array.from({ length: PIECE_POOL }, () => scene.add.image(0, 0, anyBase).setVisible(false).setTint(PIECE_TINT));
    this.freeBlasts = Array.from({ length: BOSS_BLAST_POOL }, () => {
      const sprite = scene.add.sprite(0, 0, keys.enemyDestruction('klaed', 'scout')).setVisible(false).setScale(BOSS_BLAST_SCALE);
      sprite.on(Phaser.Animations.Events.ANIMATION_COMPLETE, () => {
        sprite.setVisible(false);
        this.freeBlasts.push(sprite);
      });

      return sprite;
    });
    this.lines = scene.add.graphics().setBlendMode(Phaser.BlendModes.ADD);
    layer.add([...this.freePieces, ...this.freeBlasts, this.lines]);
  }

  /** Turns the effects on or off, with the Effects setting; off finishes what runs now. */
  setEnabled(on: boolean): void {
    this.enabled = on;
    if (!on) {
      this.finish();
    }
  }

  /** Lets the bend go off once the first frame has drawn it (#471). */
  warmed(): void {
    this.warming = false;
  }

  /**
   * Explodes an enemy at now, in seconds: the pack's explosion, and bang for
   * its sound. A boss's comes at the end of its chain.
   */
  explode(view: EnemyView, kind: EnemyKind, pose: Pose | undefined, now: number, bang: () => void): void {
    if (!this.enabled) {
      view.destroy(true);
      bang();

      return;
    }
    this.started++;
    const hull = { x: view.x, y: view.y, vx: pose?.vx ?? 0, vy: pose?.vy ?? 0, rotation: view.rotation };
    if (isLarge(kind)) {
      view.setShield(false);
      this.chains.push({ view, kind, hull, start: now, blasts: bossBlasts(ENEMY_RADIUS[view.faction][kind], Math.random), bang });

      return;
    }
    this.burst(view, kind, hull, now);
    bang();
  }

  /** Draws everything running at now, in seconds, on the camera's view. */
  update(now: number, camera: Phaser.Cameras.Scene2D.Camera): void {
    this.chains = this.chains.filter((chain) => this.stepChain(chain, now));
    this.flying = this.flying.filter((f) => {
      const at = pieceAt(f.piece, now - f.start);
      if (at === undefined) {
        f.image.setVisible(false);
        this.freePieces.push(f.image);

        return false;
      }
      f.image.setPosition(at.x, at.y).setRotation(at.rotation).setAlpha(at.alpha);

      return true;
    });
    this.lines.clear();
    this.flashes = this.flashes.filter((f) => {
      const alpha = flashAt(now - f.start);
      for (const share of FLASH_STEPS) {
        this.lines.fillStyle(BOSS_FLASH_COLOR, alpha / FLASH_STEPS.length).fillCircle(f.x, f.y, BOSS_FLASH_RADIUS * share);
      }

      return alpha > 0 || now - f.start <= 0;
    });
    const bends: ScreenWave[] = [];
    this.waves = this.waves.filter((w) => {
      const ring = ringAt(now - w.start);
      if (ring === undefined) {
        return false;
      }
      this.lines.lineStyle(SHOCKWAVE_WIDTH, SHOCKWAVE_COLOR, ring.alpha).strokeCircle(w.x, w.y, ring.radius);
      if (bends.length < SHOCKWAVES_AT_ONCE) {
        bends.push(screenWave(w.x, w.y, ring, camera.worldView, camera.zoom));
      }

      return true;
    });
    if (this.shockwave !== undefined) {
      this.shockwave.waves = bends;
      this.shockwave.band = SHOCKWAVE_BAND * camera.zoom;
      this.shockwave.active = this.warming || bends.length > 0;
    }
  }

  /** Ends everything at once, the hulls of bosses still going out included, without their bang: the connection dropped. */
  clear(): void {
    for (const chain of this.chains) {
      chain.view.destroy(false);
    }
    this.chains = [];
    this.hideAll();
  }

  get debug(): ExplosionsDebug {
    return { started: this.started, pieces: this.flying.length, waves: this.waves.length, flashes: this.flashes.length, chains: this.chains.length };
  }

  /** The pack's explosion, the pieces, and a large ship's shockwave. */
  private burst(view: EnemyView, kind: EnemyKind, hull: Hull, now: number): void {
    const texture = view.texture;
    view.destroy(true);
    const cells = shuffled(this.cells.get(texture) ?? []);
    const count = pieceCount(isLarge(kind), cells.length);
    for (const cell of cells.slice(0, count)) {
      const image = this.freePieces.pop();
      if (image === undefined) {
        break;
      }
      const piece = launchPiece(hull, cell, Math.random);
      image.setTexture(texture, cell.frame).setPosition(piece.x, piece.y).setRotation(piece.rotation).setAlpha(1).setVisible(true);
      this.flying.push({ image, piece, start: now });
    }
    if (isLarge(kind)) {
      this.waves.push({ x: hull.x, y: hull.y, start: now });
    }
  }

  /** Steps a boss's chain at now; false once it has burst. */
  private stepChain(chain: Chain, now: number): boolean {
    const t = now - chain.start;
    const due = chain.blasts.filter((b) => b.at <= t);
    chain.blasts = chain.blasts.filter((b) => b.at > t);
    for (const blast of due) {
      const sprite = this.freeBlasts.pop();
      if (sprite === undefined) {
        break;
      }
      const at = rotateOffset(blast.dx, blast.dy, chain.hull.rotation);
      sprite.setPosition(chain.view.x + at.x, chain.view.y + at.y).setRotation(Math.random() * 2 * Math.PI).setVisible(true);
      sprite.play(keys.enemyDestruction(chain.view.faction, 'scout'));
    }
    if (t < BOSS_CHAIN_S) {
      chain.view.moveTo(chain.hull.x + chain.hull.vx * t, chain.hull.y + chain.hull.vy * t);

      return true;
    }
    this.burst(chain.view, chain.kind, { ...chain.hull, x: chain.view.x, y: chain.view.y }, now);
    this.flashes.push({ x: chain.view.x, y: chain.view.y, start: now });
    chain.bang();

    return false;
  }

  /** Bursts every boss going out now, and hides the rest: Effects went off. */
  private finish(): void {
    for (const chain of this.chains) {
      chain.view.destroy(true);
      chain.bang();
    }
    this.chains = [];
    this.hideAll();
  }

  private hideAll(): void {
    for (const f of this.flying) {
      f.image.setVisible(false);
      this.freePieces.push(f.image);
    }
    this.flying = [];
    this.waves = [];
    this.flashes = [];
    this.lines.clear();
    if (this.shockwave !== undefined) {
      this.shockwave.waves = [];
      this.shockwave.active = this.warming;
    }
  }
}

/** The pieces the boot scene cut from texture, with their offsets from the hull's center. */
function pieceFrames(texture: Phaser.Textures.Texture): PieceFrame[] {
  const base = texture.get(0);

  return texture
    .getFrameNames()
    .filter((name) => name.startsWith(PIECE_FRAME_PREFIX))
    .map((name) => {
      const f = texture.get(name);

      return { frame: name, dx: f.cutX + f.width / 2 - (base.cutX + base.width / 2), dy: f.cutY + f.height / 2 - (base.cutY + base.height / 2) };
    });
}

/** items in a random order. */
function shuffled<T>(items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const a = out[i];
    const b = out[j];
    if (a !== undefined && b !== undefined) {
      out[i] = b;
      out[j] = a;
    }
  }

  return out;
}
