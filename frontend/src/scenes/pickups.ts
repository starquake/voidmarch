import Phaser from 'phaser';

import { addLabel } from './labels.ts';
import { pulse, towardWhite, type DroppedBy } from '../net/dropped.ts';
import { keys } from '../sprites.ts';
import { tierColor, tierFromPickup, type PartId, type Unlocks } from '../sim/parts.ts';
import {
  PICKUP_BLINK_BEFORE,
  PICKUP_GLOW_DISTANCE,
  PICKUP_GLOW_QUALITY,
  PICKUP_GLOW_STRENGTH,
  PICKUP_LABEL_OFFSET,
  PICKUP_PULSE_MS,
  PICKUP_PULSE_STRENGTH,
  PICKUP_PULSE_WHITEN,
  PICKUP_USELESS_ALPHA,
} from '../sim/tuning.ts';

/** A part on the ground, as the server dropped it; ticks are the server's. */
export interface Pickup {
  id: number;
  part: PartId;
  x: number;
  y: number;
  tick: number;
  goneTick: number;
  /** The ship that dropped it as it went down (#413); undefined for a part a kill left. */
  dropped?: DroppedBy;
}

/** What a pickup looks like to this player: the tiers they own, and whether they can bring back a dropped part. */
export interface PickupViewer {
  unlocks: Unlocks;
  canSave: (dropped: DroppedBy) => boolean;
  labelResolution: number;
}

interface Drawn {
  pickup: Pickup;
  sprite: Phaser.GameObjects.Sprite;
  blinking: boolean;
  /** A dropped part's owner, under it. */
  label: Phaser.GameObjects.Text | undefined;
  /** The glow of a dropped part this player can bring back, which pulses, and its tier's color. */
  pulsing: { glow: Phaser.Filters.Glow; color: number } | undefined;
}

/**
 * The pickups on the ground (#77): the Pickups Pack's icon, glowing in the
 * tier it would give this player, still until it starts to blink, and gone
 * when its time is up. A part a ship dropped as it went down has its
 * owner's name under it, and its glow pulses for whoever can bring it back
 * (#413).
 */
export class PickupsView {
  private readonly scene: Phaser.Scene;
  private readonly layer: Phaser.GameObjects.Layer;
  private readonly drawn = new Map<number, Drawn>();
  /** The server tick and tick rate of the last update. */
  private tick = 0;
  private tickRate = 1;

  constructor(scene: Phaser.Scene, layer: Phaser.GameObjects.Layer) {
    this.scene = scene;
    this.layer = layer;
  }

  /** Puts a pickup down, drawn for viewer. */
  add(pickup: Pickup, viewer: PickupViewer): void {
    this.remove(pickup.id);
    const sprite = this.scene.add.sprite(pickup.x, pickup.y, keys.pickup(pickup.part), 0);
    this.layer.add(sprite);
    let label: Phaser.GameObjects.Text | undefined;
    if (pickup.dropped !== undefined) {
      const { name, color } = pickup.dropped;
      label = addLabel(this.scene, pickup.x, pickup.y + PICKUP_LABEL_OFFSET, name, `#${color.toString(16).padStart(6, '0')}`, viewer.labelResolution);
      this.layer.add(label);
    }
    const drawn: Drawn = { pickup, sprite, blinking: false, label, pulsing: undefined };
    this.drawn.set(pickup.id, drawn);
    this.grade(drawn, viewer);
  }

  remove(id: number): void {
    const drawn = this.drawn.get(id);
    drawn?.sprite.destroy();
    drawn?.label?.destroy();
    this.drawn.delete(id);
  }

  clear(): void {
    for (const id of [...this.drawn.keys()]) {
      this.remove(id);
    }
  }

  /** Redraws every pickup's glow, after this player's unlocks or squadron changed. */
  regrade(viewer: PickupViewer): void {
    for (const drawn of this.drawn.values()) {
      this.grade(drawn, viewer);
    }
  }

  /**
   * Blinks the pickups in their last seconds and removes the ones whose time
   * is up, at the server tick, and pulses the dropped parts' glow at nowMs.
   */
  update(tick: number, tickRate: number, nowMs: number): void {
    this.tick = tick;
    this.tickRate = tickRate;
    const strength = pulse(nowMs, PICKUP_PULSE_MS);
    for (const [id, d] of this.drawn) {
      if (tick >= d.pickup.goneTick) {
        this.remove(id);
        continue;
      }
      if (!d.blinking && tick >= d.pickup.goneTick - PICKUP_BLINK_BEFORE * tickRate) {
        d.blinking = true;
        d.sprite.play(keys.pickup(d.pickup.part));
      }
      if (d.pulsing !== undefined) {
        d.pulsing.glow.outerStrength = PICKUP_GLOW_STRENGTH * (1 + (PICKUP_PULSE_STRENGTH - 1) * strength);
        d.pulsing.glow.color = towardWhite(d.pulsing.color, PICKUP_PULSE_WHITEN * strength);
      }
    }
  }

  /** The pickups within reach of (x, y). */
  near(x: number, y: number, reach: number): Pickup[] {
    return [...this.drawn.values()]
      .map((d) => d.pickup)
      .filter((p) => Math.hypot(p.x - x, p.y - y) <= reach);
  }

  /** The pickups on the ground, for the E2E tests. */
  get items(): Pickup[] {
    return [...this.drawn.values()].map((d) => d.pickup);
  }

  /** The dropped parts on the ground as drawn, for the E2E tests: whose, the name under each, whether it pulses and blinks, and the seconds it has left. */
  get droppedItems(): { id: number; owner: string; label: string; pulsing: boolean; blinking: boolean; secondsLeft: number }[] {
    return [...this.drawn.values()].flatMap(({ pickup, label, pulsing, blinking }) =>
      pickup.dropped === undefined || label === undefined
        ? []
        : [{ id: pickup.id, owner: pickup.dropped.owner, label: label.text, pulsing: pulsing !== undefined, blinking, secondsLeft: (pickup.goneTick - this.tick) / this.tickRate }],
    );
  }

  private grade(drawn: Drawn, viewer: PickupViewer): void {
    const { sprite, pickup } = drawn;
    const tier = pickup.dropped === undefined ? tierFromPickup(viewer.unlocks, pickup.part) : savedTier(pickup.dropped, viewer);
    sprite.setAlpha(tier === undefined ? PICKUP_USELESS_ALPHA : 1);
    sprite.filters?.internal.clear();
    drawn.pulsing = undefined;
    const color = tier === undefined ? undefined : tierColor(tier);
    if (color === undefined) {
      return;
    }
    const glow = wearPickupGlow(sprite, color);
    if (pickup.dropped !== undefined && glow !== undefined) {
      drawn.pulsing = { glow, color };
    }
  }
}

/** The tier a dropped part goes back to, for a player who can bring it back; undefined, drawn faint, for anyone else. */
function savedTier(dropped: DroppedBy, viewer: PickupViewer): number | undefined {
  return viewer.canSave(dropped) ? dropped.tier : undefined;
}

/** Puts a pickup's tier glow on image, in color (0xRRGGBB); the boot's warm-up wears the same (#471). */
export function wearPickupGlow(image: Phaser.GameObjects.Image | Phaser.GameObjects.Sprite, color: number): Phaser.Filters.Glow | undefined {
  image.enableFilters();

  return image.filters?.internal.addGlow(color, PICKUP_GLOW_STRENGTH, 0, 1, false, PICKUP_GLOW_QUALITY, PICKUP_GLOW_DISTANCE);
}
