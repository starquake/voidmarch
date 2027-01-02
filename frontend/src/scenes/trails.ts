import Phaser from 'phaser';

import { ENGINES, type EngineId } from '../sim/loadout.ts';
import { TRAIL_ALPHA, TRAIL_END_SCALE, TRAIL_LIFESPAN_MS, TRAIL_MAX_FLAMES } from '../sim/tuning.ts';
import { keys } from '../sprites.ts';
import type { ShipParent } from './shipview.ts';

/**
 * The fading trails behind the players' thrusting ships (#605): copies of
 * each engine's own flame, left where the ship was. One emitter per engine,
 * since an emitter draws from one texture, all made at boot.
 */
export class Trails {
  private readonly emitters: Record<EngineId, Phaser.GameObjects.Particles.ParticleEmitter>;
  /** The rotation of the next flame, in degrees, read as it is emitted. */
  private rotate = 0;
  private on = true;

  constructor(scene: Phaser.Scene, layer: ShipParent) {
    const emitter = (engine: EngineId): Phaser.GameObjects.Particles.ParticleEmitter => {
      const key = keys.flamePowering(engine);
      const frames = scene.textures.get(key).getFrameNames();

      return scene.add.particles(0, 0, key, {
        frame: frames,
        lifespan: TRAIL_LIFESPAN_MS,
        speed: 0,
        alpha: { start: TRAIL_ALPHA, end: 0 },
        scale: { start: 1, end: TRAIL_END_SCALE },
        rotate: () => this.rotate,
        blendMode: Phaser.BlendModes.ADD,
        emitting: false,
        maxAliveParticles: TRAIL_MAX_FLAMES,
      });
    };
    this.emitters = Object.fromEntries(ENGINES.map((engine) => [engine, emitter(engine)])) as Record<
      EngineId,
      Phaser.GameObjects.Particles.ParticleEmitter
    >;
    layer.add(Object.values(this.emitters));
  }

  /** Leaves one flame of engine at (x, y), turned by rotation in radians, as the ship's own is drawn. */
  emit(engine: EngineId, x: number, y: number, rotation: number): void {
    if (!this.on) {
      return;
    }
    this.rotate = Phaser.Math.RadToDeg(rotation);
    this.emitters[engine].emitParticleAt(x, y, 1);
  }

  /** Follows the Effects setting: off leaves no trail and clears the one drawn. */
  setOn(on: boolean): void {
    this.on = on;
    if (!on) {
      for (const e of Object.values(this.emitters)) {
        e.killAll();
      }
    }
  }

  /** How many flames show, for the E2E tests. */
  get shown(): number {
    return Object.values(this.emitters).reduce((n, e) => n + e.getAliveParticleCount(), 0);
  }
}
