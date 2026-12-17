import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { bakeGlow, double } from './glow.ts';
import { pieceFrames, type LayerLayout } from './layers.ts';
import { ENEMY_FACTIONS } from './sim/enemies.ts';
import { WEAPONS } from './sim/loadout.ts';
import { PROJECTILE_KINDS } from './sim/rules.gen.ts';
import { ENEMY_FIRE_GLOW_COLOR, ENEMY_FIRE_GLOW_DISTANCE, ENEMY_FIRE_GLOW_QUALITY, ENEMY_FIRE_GLOW_STRENGTH } from './sim/tuning.ts';
import { animationFrames, BOOT_FACTIONS, bootSheets, factionSheets, glowSheets, keys, layerSheets, sheets, weaponTiming } from './sprites.ts';
import { copyRect, decodePng, fingerprint } from './testutil/png.ts';

const STATIC_DIR = path.join(import.meta.dirname, '../../internal/web/static');

/** The largest texture side every WebGL GPU in use holds (#222). */
const MAX_TEXTURE_SIZE = 4096;

/** The pack's Dreadnought frames, all 128 px square, before cmd/cutsheets cut them (#236). */
const PACK_FRAME_SIZE = 128;

/**
 * Per Dreadnought sheet, a fingerprint of each frame its animation played
 * before #236, from the pack's strips as committed then (f7f01fc): frame f of
 * a strip is at f * 128 px.
 */
const PACK_FRAMES = JSON.parse(readFileSync(path.join(import.meta.dirname, 'testdata/dreadnought-frames.json'), 'utf8')) as Record<string, string[]>;

const staticFile = (url: string): string => path.join(STATIC_DIR, url.replace(/^\/static\//, ''));

/** Reads width and height from a PNG's IHDR chunk. */
const pngSize = (url: string): { width: number; height: number } => {
  const data = readFileSync(staticFile(url));

  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
};

const layout = (url: string): LayerLayout => JSON.parse(readFileSync(staticFile(url), 'utf8')) as LayerLayout;

test('every sheet matches its PNG: frames left to right, in rows of its columns', () => {
  for (const sheet of sheets()) {
    const { width, height } = pngSize(sheet.url);
    const columns = sheet.columns ?? sheet.frames;
    assert.equal(width, sheet.frameWidth * columns, `${sheet.key}: width ${String(width)}`);
    assert.equal(height, sheet.frameHeight * Math.ceil(sheet.frames / columns), `${sheet.key}: height ${String(height)}`);
  }
});

test("every stars layer's sheet holds each of its pieces' frames", () => {
  for (const sheet of layerSheets()) {
    const { width, height } = pngSize(sheet.url);
    for (const frame of pieceFrames(layout(sheet.layoutUrl))) {
      assert.ok(frame.x + frame.width <= width && frame.y + frame.height <= height, `${sheet.key} ${frame.name}`);
    }
  }
});

test('no texture the game loads or makes is wider or taller than 4096 px', () => {
  const textures = [
    ...sheets().map((s) => ({ key: s.key, ...pngSize(s.url) })),
    ...layerSheets().flatMap((s) => {
      const l = layout(s.layoutUrl);

      return [
        { key: s.key, ...pngSize(s.url) },
        { key: keys.layerFrame(s.key), width: l.width, height: l.height },
      ];
    }),
    ...glowSheets().map((s) => {
      const blank = { width: s.frameWidth, height: s.frameHeight, data: new Uint8ClampedArray(s.frameWidth * s.frameHeight * 4) };
      const glow = { color: ENEMY_FIRE_GLOW_COLOR, strength: ENEMY_FIRE_GLOW_STRENGTH, quality: ENEMY_FIRE_GLOW_QUALITY, distance: ENEMY_FIRE_GLOW_DISTANCE };
      const frame = bakeGlow(double(blank), glow);

      return { key: s.glowKey, width: frame.width * s.frames, height: frame.height };
    }),
  ];
  for (const t of textures) {
    assert.ok(t.width <= MAX_TEXTURE_SIZE && t.height <= MAX_TEXTURE_SIZE, `${t.key}: ${String(t.width)} x ${String(t.height)}`);
  }
});

test("every Dreadnought animation plays the pack's frames, pixel for pixel", () => {
  const cut = sheets().filter((s) => s.key.includes('-dreadnought-'));
  assert.deepEqual(cut.map((s) => s.key).sort(), Object.keys(PACK_FRAMES).sort());
  for (const sheet of cut) {
    const png = decodePng(readFileSync(staticFile(sheet.url)));
    const columns = sheet.columns ?? sheet.frames;
    const played = animationFrames(sheet).map((f) => {
      const x = (f % columns) * sheet.frameWidth;
      const y = Math.floor(f / columns) * sheet.frameHeight;
      const margin = { x: (PACK_FRAME_SIZE - sheet.frameWidth) / 2, y: (PACK_FRAME_SIZE - sheet.frameHeight) / 2 };

      return fingerprint(copyRect(png, x, y, sheet.frameWidth, sheet.frameHeight, PACK_FRAME_SIZE, PACK_FRAME_SIZE, margin.x, margin.y));
    });
    assert.deepEqual(played, PACK_FRAMES[sheet.key], sheet.key);
  }
});

test('every animation starts on its sheet\'s first frame, where a weapon rests', () => {
  for (const sheet of sheets()) {
    assert.equal(animationFrames(sheet)[0], 0, sheet.key);
  }
});

test("every faction's Scouts and Fighters, and every enemy bullet, have their sheets", () => {
  const loaded = new Set(sheets().map((s) => s.key));
  for (const faction of ENEMY_FACTIONS) {
    for (const kind of ['scout', 'fighter'] as const) {
      for (const key of [keys.enemyBase, keys.enemyEngine, keys.enemyWeapons, keys.enemyDestruction]) {
        assert.ok(loaded.has(key(faction, kind)), key(faction, kind));
      }
    }
  }
  const weapons: readonly string[] = WEAPONS;
  for (const id of PROJECTILE_KINDS) {
    if (!weapons.includes(id) && id !== 'shard') {
      assert.ok(loaded.has(keys.enemyBullet(id as Parameters<typeof keys.enemyBullet>[0])), id);
    }
  }
});

test("every faction's Bombers and Torpedo Ships have their sheets, the Torpedo Ship's warning as long in each", () => {
  const loaded = new Map(sheets().map((s) => [s.key, s]));
  const nairan = loaded.get(keys.enemyWeapons('nairan', 'torpedo'));
  assert.ok(nairan !== undefined);
  for (const faction of ENEMY_FACTIONS) {
    for (const kind of ['bomber', 'torpedo'] as const) {
      for (const key of [keys.enemyBase, keys.enemyEngine, keys.enemyDestruction]) {
        assert.ok(loaded.has(key(faction, kind)), key(faction, kind));
      }
    }
    const weapons = loaded.get(keys.enemyWeapons(faction, 'torpedo'));
    assert.ok(weapons !== undefined, `${faction} torpedo weapons`);
    assert.ok(Math.abs(weapons.frames / weapons.fps - nairan.frames / nairan.fps) < 0.02, `${faction}: ${String(weapons.frames / weapons.fps)} s`);
  }
});

test("each faction's fodder telegraphs a volley for about as long as the Kla'ed", () => {
  const klaed = sheets().find((s) => s.key === keys.enemyWeapons('klaed', 'scout'));
  assert.ok(klaed !== undefined);
  for (const faction of ENEMY_FACTIONS) {
    for (const kind of ['scout', 'fighter'] as const) {
      const sheet = sheets().find((s) => s.key === keys.enemyWeapons(faction, kind));
      assert.ok(sheet !== undefined);
      assert.ok(Math.abs(sheet.frames / sheet.fps - klaed.frames / klaed.fps) < 0.01, `${faction} ${kind}: ${String(sheet.frames / sheet.fps)} s`);
    }
  }
});

test("boot loads every sheet but the later factions' ships, which load with their faction (#237)", () => {
  const boot = bootSheets().map((s) => s.key);
  const later = ENEMY_FACTIONS.filter((f) => !BOOT_FACTIONS.includes(f)).flatMap((f) => factionSheets(f).map((s) => s.key));
  assert.deepEqual(BOOT_FACTIONS, ['klaed']);
  assert.deepEqual([...boot, ...later].sort(), sheets().map((s) => s.key).sort());
  assert.ok(later.length > 0 && later.every((key) => /^(nairan|nautolan)-/.test(key)), later.join(', '));
  for (const sheet of factionSheets('klaed')) {
    assert.ok(boot.includes(sheet.key), sheet.key);
  }
  for (const sheet of glowSheets()) {
    assert.ok(boot.includes(sheet.key), `${sheet.key}: every bullet, and its glow, stays at boot (#235)`);
  }
  for (const faction of ENEMY_FACTIONS) {
    const own = factionSheets(faction).map((s) => s.key);
    assert.ok(own.includes(keys.enemyBase(faction, 'scout')) && own.includes(keys.enemyDestruction(faction, 'dreadnought')), faction);
    assert.ok(own.every((key) => key.startsWith(`${faction}-`)), faction);
  }
});

test('sheet keys are unique', () => {
  const all = sheets().map((s) => s.key);
  assert.equal(new Set(all).size, all.length);
});

test('release frames are inside each weapon sheet, in order', () => {
  for (const id of WEAPONS) {
    const timing = weaponTiming(id);
    let previous = 0;
    for (const frame of timing.releaseFrames) {
      assert.ok(frame > previous && frame < timing.frames, `${id}: release frame ${frame}`);
      previous = frame;
    }
  }
});
