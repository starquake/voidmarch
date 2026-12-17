import Phaser from 'phaser';

import { FactionLoads } from '../factionloads.ts';
import type { EnemyFaction } from '../sim/enemies.ts';
import { animationFrames, BOOT_FACTIONS, factionSheets, type Sheet } from '../sprites.ts';

/** Queues sheet on loader, laid out as its frames are. */
export function loadSheet(loader: Phaser.Loader.LoaderPlugin, sheet: Sheet): void {
  loader.spritesheet(sheet.key, sheet.url, {
    frameWidth: sheet.frameWidth,
    frameHeight: sheet.frameHeight,
    // A grid's last row can have empty cells.
    endFrame: sheet.frames - 1,
  });
}

/** Makes sheet's animation, for a sheet that plays one. */
export function addSheetAnimation(anims: Phaser.Animations.AnimationManager, sheet: Sheet): void {
  if (sheet.fps > 0 && !anims.exists(sheet.key)) {
    anims.create({
      key: sheet.key,
      frames: anims.generateFrameNumbers(sheet.key, { frames: animationFrames(sheet) }),
      frameRate: sheet.fps,
      repeat: sheet.loop ? -1 : 0,
    });
  }
}

/**
 * Loads a faction's ship sheets in the background the first time the game
 * needs them (#237); boot already loaded BOOT_FACTIONS'. Each sheet is in
 * the textures and its animation made before anything waiting runs.
 */
export class FactionSheets {
  private readonly scene: Phaser.Scene;
  private readonly loads = new FactionLoads(BOOT_FACTIONS);
  /** The factions with a retry timer running. */
  private readonly retrying = new Set<EnemyFaction>();

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    // The scene's loader also brings the music in, so only these keys count.
    scene.load.on(Phaser.Loader.Events.FILE_COMPLETE, (key: string) => {
      const faction = this.loads.fileLoaded(key);
      if (faction !== undefined) {
        this.finish(faction);
      }
    });
    scene.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, (file: Phaser.Loader.File) => {
      this.retry(this.loads.fileFailed(file.key));
    });
    // Each file's complete comes before the pass's, so anything left pending failed.
    scene.load.on(Phaser.Loader.Events.COMPLETE, () => {
      this.retry(this.loads.settle());
    });
  }

  /** Asks again for each dropped faction that ships still wait for, after its backoff; one timer per faction. */
  private retry(dropped: readonly EnemyFaction[]): void {
    for (const faction of dropped) {
      const delay = this.loads.retryDelay(faction);
      if (delay === undefined || this.retrying.has(faction)) {
        continue;
      }
      this.retrying.add(faction);
      this.scene.time.delayedCall(delay, () => {
        this.retrying.delete(faction);
        if (this.loads.retryDelay(faction) !== undefined) {
          this.need(faction);
        }
      });
    }
  }

  /** Starts loading faction's sheets, unless they are in or on their way. */
  need(faction: EnemyFaction): void {
    if (!this.loads.idle(faction)) {
      return;
    }
    const missing = factionSheets(faction).filter((sheet) => !this.scene.textures.exists(sheet.key));
    if (this.loads.start(faction, missing.map((sheet) => sheet.key))) {
      this.finish(faction);

      return;
    }
    for (const sheet of missing) {
      loadSheet(this.scene.load, sheet);
    }
    this.scene.load.start();
  }

  /**
   * Runs fn once faction's ships can be drawn, loading their sheets if they
   * aren't on their way: now, if they are in. Returns what stops it waiting.
   */
  whenLoaded(faction: EnemyFaction, fn: () => void): () => void {
    this.need(faction);

    return this.loads.whenLoaded(faction, fn);
  }

  private finish(faction: EnemyFaction): void {
    for (const sheet of factionSheets(faction)) {
      addSheetAnimation(this.scene.anims, sheet);
    }
    this.loads.finish(faction);
  }
}
