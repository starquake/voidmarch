import Phaser from 'phaser';

import { keys } from '../sprites.ts';
import type { EnemyFaction, EnemyKind } from '../sim/enemies.ts';
import { BOMBER_WARN_TINT, TELEPORT_WHITE } from '../sim/tuning.ts';
import type { FactionSheets } from './factionsheets.ts';
import { SPRITE_FACING, type ShipParent } from './shipview.ts';
import { TeleportEffect } from './teleportview.ts';

/** How long a hit flashes an enemy white. */
const FLASH_MS = 70;

/**
 * An enemy drawn from its faction's pack parts: engine, base, weapon; then its
 * destruction. Its parts are made once its faction's sheets are in (#237);
 * until then it is placed but not drawn.
 */
export class EnemyView {
  readonly kind: EnemyKind;
  readonly faction: EnemyFaction;
  private readonly root: Phaser.GameObjects.Container;
  private base: Phaser.GameObjects.Image | undefined;
  /** The weapons, for the kinds whose pack draws them; a Bomber has none (#137), nor a Support Ship (#184). */
  private weapon: Phaser.GameObjects.Sprite | undefined;
  /** The shield bubble, for the kinds that have one (#89). */
  private shield: Phaser.GameObjects.Sprite | undefined;
  private shieldUp = false;
  private readonly scene: Phaser.Scene;
  private readonly parent: ShipParent;
  private teleporting: TeleportEffect | undefined;
  /** Stops waiting for its faction's sheets, once it goes. */
  private readonly stopWaiting: () => void;

  constructor(scene: Phaser.Scene, parent: ShipParent, kind: EnemyKind, faction: EnemyFaction, sheets: FactionSheets) {
    this.scene = scene;
    this.parent = parent;
    this.kind = kind;
    this.faction = faction;
    this.root = scene.add.container(0, 0);
    parent.add(this.root);
    this.stopWaiting = sheets.whenLoaded(faction, () => {
      this.build();
    });
  }

  /** Whether its parts are made, so it shows: false until its faction's sheets are in, for the E2E tests. */
  get drawn(): boolean {
    return this.base !== undefined;
  }

  private build(): void {
    const { scene, faction, kind } = this;
    const engine = scene.add.sprite(0, 0, keys.enemyEngine(faction, kind)).play(keys.enemyEngine(faction, kind));
    this.base = scene.add.image(0, 0, keys.enemyBase(faction, kind));
    const parts: Phaser.GameObjects.GameObject[] = [engine, this.base];
    if (scene.textures.exists(keys.enemyWeapons(faction, kind))) {
      const weapon = scene.add.sprite(0, 0, keys.enemyWeapons(faction, kind), 0);
      weapon.on(Phaser.Animations.Events.ANIMATION_COMPLETE, () => {
        weapon.setFrame(0);
      });
      this.weapon = weapon;
      parts.push(weapon);
    }
    if (scene.textures.exists(keys.enemyShield(faction, kind))) {
      this.shield = scene.add.sprite(0, 0, keys.enemyShield(faction, kind)).play(keys.enemyShield(faction, kind)).setVisible(this.shieldUp);
      parts.push(this.shield);
    }
    this.root.add(parts);
  }

  get x(): number {
    return this.root.x;
  }

  get y(): number {
    return this.root.y;
  }

  place(x: number, y: number, angle: number): void {
    this.root.setPosition(x, y).setRotation(angle + SPRITE_FACING);
  }

  /** Shows the shield bubble while the shield holds a charge. */
  setShield(up: boolean): void {
    this.shieldUp = up;
    this.shield?.setVisible(up);
  }

  /** Whether the shield bubble shows, for the E2E tests. */
  get shieldShown(): boolean {
    return this.shield?.visible ?? false;
  }

  /** The telegraph before a volley leaves in ms: the weapon animation, or without weapons a blue glow for that long. */
  warn(ms: number): void {
    if (this.weapon !== undefined) {
      this.weapon.play(keys.enemyWeapons(this.faction, this.kind));

      return;
    }
    const base = this.base;
    if (base === undefined) {
      return;
    }
    base.setTint(BOMBER_WARN_TINT).setTintMode(Phaser.TintModes.ADD);
    this.scene.time.delayedCall(ms, () => {
      base.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
    });
  }

  /** A short white flash where a shot landed. */
  flash(): void {
    const base = this.base;
    if (base === undefined) {
      return;
    }
    base.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
    this.scene.time.delayedCall(FLASH_MS, () => {
      base.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
    });
  }

  /** Starts teleporting out at now, in seconds (#223): the derelict's teleport (#190), size times as big. */
  teleport(now: number, size: number): void {
    if (this.teleporting !== undefined) {
      return;
    }
    this.setShield(false);
    this.teleporting = new TeleportEffect(this.scene, this.parent, this.root.x, this.root.y, this.root.rotation, now, size);
    this.step(now);
  }

  /** Draws its teleport at now, in seconds; true once it's over, false while it runs or before it starts. */
  step(now: number): boolean {
    const f = this.teleporting?.step(now);
    if (f === undefined) {
      return false;
    }
    if (f.white) {
      this.base?.setTint(TELEPORT_WHITE).setTintMode(Phaser.TintModes.FILL);
    }
    this.root.setScale(f.hullScale).setVisible(f.hullScale > 0);

    return f.done;
  }

  /** Goes, after the pack's destruction animation in place of the ship when it explodes. */
  destroy(explode = false): void {
    this.stopWaiting();
    this.teleporting?.destroy();
    this.teleporting = undefined;
    if (!explode || !this.drawn) {
      this.root.destroy();

      return;
    }
    const boom = this.scene.add
      .sprite(this.root.x, this.root.y, keys.enemyDestruction(this.faction, this.kind))
      .setRotation(this.root.rotation);
    this.root.parentContainer.add(boom);
    this.root.destroy();
    boom.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => {
      boom.destroy();
    });
    boom.play(keys.enemyDestruction(this.faction, this.kind));
  }
}
