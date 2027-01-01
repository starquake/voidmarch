import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  ALL_OPEN,
  arrowEdge,
  arrowFootprint,
  boxesMeet,
  clearOfHud,
  closedEdges,
  fadeColor,
  HOME_SECTOR,
  goldArrowSector,
  missionArrow,
  sectorOpen,
  missionArrowLabel,
  missionBanner,
  missionNewsWaits,
  missionCompleteBanner,
  ringTint,
  sectorFaction,
  SECTOR_NAMES,
  sectorCenter,
  sectorCorners,
  sectorLine,
  sectorName,
  sectorState,
  sectorsInView,
} from './sectors.ts';
import { touchButtons } from './touch.ts';
import { RING_TINTS } from './tuning.ts';
import { SECTOR_RADIUS, WORLD_APOTHEM } from './rules.gen.ts';

/** Ring 1's centers, a sector's width apart from home's. */
const ACROSS = 1.5 * SECTOR_RADIUS;
const DOWN = Math.sqrt(3) * SECTOR_RADIUS;
const APOTHEM = DOWN / 2;

test('sectors are named like the Go sim names them', () => {
  assert.equal(sectorName(0, 0), 'D4');
  assert.equal(sectorName(0, -DOWN), 'D3');
  assert.equal(sectorName(ACROSS, DOWN / 2), 'E4');
  assert.equal(sectorName(ACROSS, -DOWN / 2), 'E3');
  assert.equal(sectorName(-ACROSS, -DOWN / 2), 'C3');
  assert.equal(sectorName(-ACROSS, DOWN / 2), 'C4');
  assert.equal(sectorName(0, DOWN), 'D5');
  assert.equal(sectorName(0, APOTHEM - 1), 'D4');
  assert.equal(sectorName(0, APOTHEM + 1), 'D5');
  assert.equal(sectorName(SECTOR_RADIUS - 1, 0), 'D4');
  assert.equal(sectorName(0, -3 * DOWN), 'D1');
  assert.equal(sectorName(3 * ACROSS, 1.5 * DOWN), 'G5');
  assert.equal(sectorName(-3 * ACROSS, 1.5 * DOWN), 'A5');
  assert.equal(sectorName(0, -3 * DOWN - APOTHEM - 1), undefined);
  assert.equal(sectorName(WORLD_APOTHEM, 0), undefined);
  assert.equal(HOME_SECTOR, 'D4');
});

test('the HUD line names the sector and its state', () => {
  const cleared = new Set(['E4']);
  assert.equal(sectorLine(0, 300, cleared), 'Sector D4 · home');
  assert.equal(sectorLine(ACROSS, DOWN / 2, cleared), 'Sector E4 · cleared');
  assert.equal(sectorLine(-ACROSS, DOWN / 2, cleared), 'Sector C4 · hostile');
  assert.equal(sectorLine(-ACROSS, DOWN / 2, undefined), 'Sector C4');
  assert.equal(sectorLine(WORLD_APOTHEM * 2, 0, cleared), '');
  assert.equal(sectorState('D4', undefined), 'home');
});

test('a frontier opens rings up to its count, and single sectors on their own', () => {
  const frontier = { openRings: 1, opened: new Set(['D2']) };
  assert.ok(sectorOpen('D3', frontier) && sectorOpen('D2', frontier));
  assert.ok(!sectorOpen('C2', frontier) && !sectorOpen('D1', frontier));
  assert.ok(sectorOpen('D1', ALL_OPEN));
  assert.ok(!sectorOpen('Z9', ALL_OPEN));
  assert.equal(sectorLine(0, -2 * DOWN, new Set(), { openRings: 1, opened: new Set() }), 'Sector D2 · closed');
  assert.equal(sectorLine(0, 0, undefined, { openRings: 1, opened: new Set() }), 'Sector D4 · home');
});

test('the closed edge runs where ring 1 meets ring 2: 18 sides with only ring 1 open', () => {
  assert.equal(closedEdges(ALL_OPEN).length, 0);
  const edges = closedEdges({ openRings: 1, opened: new Set() });
  assert.equal(edges.length, 18);
  // One of them is D3's top side, between D3 and D2.
  const top = -1.5 * DOWN;
  assert.ok(edges.some(({ a, b }) => Math.abs(a.y - top) < 1e-6 && Math.abs(b.y - top) < 1e-6));
  // Opening D2 moves its sides out: D3's top is no longer an edge, and D2 has 5 sides on closed ones.
  const withD2 = closedEdges({ openRings: 1, opened: new Set(['D2']) });
  assert.ok(!withD2.some(({ a, b }) => Math.abs(a.y - top) < 1e-6 && Math.abs(b.y - top) < 1e-6));
});

test('the grid is home and three rings, 37 sectors', () => {
  assert.equal(SECTOR_NAMES.length, 37);
  assert.equal(new Set(SECTOR_NAMES).size, 37);
  assert.ok(SECTOR_NAMES.includes('D4') && SECTOR_NAMES.includes('A2') && !SECTOR_NAMES.includes('A1'));
  for (const name of SECTOR_NAMES) {
    const center = sectorCenter(name);
    assert.ok(center !== undefined);
    assert.equal(sectorName(center.x, center.y), name);
  }
});

test('a sector\'s corners are its radius from its center, and home shares two with each neighbor', () => {
  const home = sectorCorners('D4');
  assert.equal(home.length, 6);
  for (const corner of home) {
    assert.ok(Math.abs(Math.hypot(corner.x, corner.y) - SECTOR_RADIUS) < 1e-9);
  }
  assert.deepEqual(home[0], { x: SECTOR_RADIUS, y: 0 });
  const shared = sectorCorners('E4').filter((c) => home.some((h) => Math.hypot(h.x - c.x, h.y - c.y) < 1e-6));
  assert.equal(shared.length, 2);
  assert.deepEqual(sectorCorners('A1'), []);
});

test('sector centers come from their names', () => {
  assert.deepEqual(sectorCenter('D4'), { x: 0, y: 0 });
  assert.deepEqual(sectorCenter('C3'), { x: -ACROSS, y: -DOWN / 2 });
  assert.equal(sectorCenter('H1'), undefined);
  assert.equal(sectorCenter('A1'), undefined);
  assert.equal(sectorCenter('A0'), undefined);
  assert.equal(sectorCenter('D04'), undefined);
  assert.equal(sectorCenter(''), undefined);
});

test('the mission arrow points from the screen edge toward the mission', () => {
  const right = missionArrow({ x: 0, y: DOWN / 2 }, 'E4', 1000, 600, 20);
  assert.ok(right !== undefined);
  assert.equal(Math.round(right.x), 980);
  assert.equal(Math.round(right.y), 300);
  assert.equal(right.angle, 0);
  const up = missionArrow({ x: 0, y: 0 }, 'D3', 1000, 600, 20);
  assert.ok(up !== undefined);
  assert.equal(Math.round(up.x), 500);
  assert.equal(Math.round(up.y), 20);
  const corner = missionArrow({ x: 0, y: 0 }, 'E4', 1000, 600, 20);
  assert.ok(corner !== undefined && Math.round(corner.x) === 980 && corner.y > 300 && corner.y < 580);
  assert.equal(missionArrow({ x: ACROSS, y: DOWN / 2 + 10 }, 'E4', 1000, 600, 20), undefined);
  assert.equal(missionArrow({ x: 0, y: 0 }, 'Z9', 1000, 600, 20), undefined);
});

test('the mission arrow keeps its margin inside the safe area, on each side by itself (#549)', () => {
  const island = { top: 30, right: 62, bottom: 20, left: 62 };
  const at = (ship: { x: number; y: number }, target: string, insets?: typeof island) => {
    const a = missionArrow(ship, target, 1000, 600, 20, insets);
    assert.ok(a !== undefined);

    return { x: Math.round(a.x), y: Math.round(a.y) };
  };
  assert.deepEqual(at({ x: 0, y: DOWN / 2 }, 'E4', island), { x: 918, y: 300 });
  assert.deepEqual(at({ x: 0, y: DOWN / 2 }, 'C4', island), { x: 82, y: 300 });
  assert.deepEqual(at({ x: 0, y: 0 }, 'D3', island), { x: 500, y: 50 });
  assert.deepEqual(at({ x: 0, y: 0 }, 'D5', island), { x: 500, y: 560 });
  // An island on the left alone moves only the arrows on the left.
  const left = { top: 0, right: 0, bottom: 0, left: 62 };
  assert.deepEqual(at({ x: 0, y: DOWN / 2 }, 'C4', left), { x: 82, y: 300 });
  assert.deepEqual(at({ x: 0, y: DOWN / 2 }, 'E4', left), { x: 980, y: 300 });
  // No insets: as before.
  assert.deepEqual(at({ x: 0, y: DOWN / 2 }, 'C4'), { x: 20, y: 300 });
  assert.deepEqual(at({ x: 0, y: 0 }, 'D5'), { x: 500, y: 580 });
});

test('boxes meet when they overlap or come closer than the gap', () => {
  const a = { x: 0, y: 0, width: 10, height: 10 };
  assert.equal(boxesMeet(a, { x: 5, y: 5, width: 10, height: 10 }), true);
  assert.equal(boxesMeet(a, { x: 10, y: 0, width: 10, height: 10 }), false, 'side by side');
  assert.equal(boxesMeet(a, { x: 14, y: 0, width: 10, height: 10 }, 6), true, 'closer than the gap');
  assert.equal(boxesMeet(a, { x: 16, y: 0, width: 10, height: 10 }, 6), false);
  assert.equal(boxesMeet(a, { x: 0, y: 16, width: 10, height: 10 }, 6), false);
});

test("an edge arrow's line is missionArrow's, and its footprint holds the arrow and its label", () => {
  assert.deepEqual(arrowEdge(1000, 600, 20), { x: 20, y: 20, width: 960, height: 560 });
  assert.equal(Math.round(missionArrow({ x: 0, y: DOWN / 2 }, 'E4', 1000, 600, 20)?.x ?? 0), 20 + 960, "missionArrow's right side");
  assert.deepEqual(arrowEdge(1000, 600, 20, { top: 30, right: 62, bottom: 20, left: 62 }), { x: 82, y: 50, width: 836, height: 510 });
  // Pointing up, the label sits below the arrow.
  const up = arrowFootprint(-Math.PI / 2, 10, 2, { width: 60, height: 14 })(100, 20);
  assert.deepEqual(
    { x: Math.round(up.x), y: Math.round(up.y), width: Math.round(up.width), height: Math.round(up.height) },
    { x: 70, y: 10, width: 60, height: 37 },
  );
  // Pointing right, the label sits left of it.
  const right = arrowFootprint(0, 10, 2, { width: 60, height: 14 })(500, 100);
  assert.deepEqual(right, { x: 450, y: 90, width: 60, height: 20 });
});

/** The HUD at 1280x720, in CSS pixels, as the preview drew it (#606, the test of #611, screenshot 28). */
const HUD_1280 = {
  fullscreen: { x: 12, y: 12, width: 136, height: 38 },
  panel: { x: 96, y: 96, width: 280, height: 102 },
  gauge: { x: 12, y: 648, width: 398, height: 60 },
  minimap: { x: 1015, y: 95, width: 235, height: 250 },
  keys: { x: 1060, y: 690, width: 208, height: 18 },
};

test('an edge arrow slides along the edge until it and its label clear the HUD: right of Fullscreen, up from the part slots (#606, after the test of #611)', () => {
  const edge = arrowEdge(1280, 720, 44);
  const hud = Object.values(HUD_1280);
  const label = { width: 62, height: 16 };
  const place = (angle: number) => {
    // Where the ray from the middle meets the edge, at this angle.
    const reach = Math.min(edge.width / 2 / Math.max(Math.abs(Math.cos(angle)), 1e-9), edge.height / 2 / Math.max(Math.abs(Math.sin(angle)), 1e-9));
    const from = { x: 640 + Math.cos(angle) * reach, y: 360 + Math.sin(angle) * reach, angle };
    const footprint = arrowFootprint(angle, 24, 1.4, label);

    return { from, to: clearOfHud(from, edge, footprint, hud, 2, 6), footprint };
  };
  const clearOf = (p: { x: number; y: number }, footprint: (x: number, y: number) => { x: number; y: number; width: number; height: number }) =>
    hud.filter((b) => boxesMeet(footprint(p.x, p.y), b, 6)).length === 0;

  // Toward the top left, as "Mission C3" was, under Fullscreen: it moves right along the top.
  const topLeft = place((-150 * Math.PI) / 180);
  assert.equal(clearOf(topLeft.from, topLeft.footprint), false, 'it met Fullscreen');
  assert.equal(topLeft.to.y, 44, 'still on the top edge');
  assert.ok(topLeft.to.x > topLeft.from.x && topLeft.to.x - 24 >= 148 + 6, 'right of Fullscreen');
  assert.ok(clearOf(topLeft.to, topLeft.footprint));
  assert.equal(clearOf({ x: topLeft.to.x - 2, y: 44 }, topLeft.footprint), false, 'no further than it needs');
  assert.equal(topLeft.to.angle, topLeft.from.angle, 'it still points the same way');

  // Toward the bottom left, as "Attack C4" was, over the part slots: up the left edge is nearer than past them.
  const bottomLeft = place((150 * Math.PI) / 180);
  assert.equal(clearOf(bottomLeft.from, bottomLeft.footprint), false, 'it met the part slots');
  assert.equal(bottomLeft.to.x, 44, 'on the left edge');
  assert.ok(bottomLeft.to.y < 648 && clearOf(bottomLeft.to, bottomLeft.footprint));

  // A way clear of everything stays where it is.
  const down = place(Math.PI / 2);
  assert.deepEqual(down.to, down.from);
});

test('at 1280x720, an edge arrow toward any side, each degree round, clears every box of the HUD (#606, after the test of #611)', () => {
  const edge = arrowEdge(1280, 720, 44);
  const hud = Object.values(HUD_1280);
  for (const label of [
    { width: 62, height: 16 },
    { width: 110, height: 16 },
  ]) {
    for (let degree = 0; degree < 360; degree++) {
      const angle = (degree * Math.PI) / 180;
      const reach = Math.min(edge.width / 2 / Math.max(Math.abs(Math.cos(angle)), 1e-9), edge.height / 2 / Math.max(Math.abs(Math.sin(angle)), 1e-9));
      const from = { x: 640 + Math.cos(angle) * reach, y: 360 + Math.sin(angle) * reach, angle };
      const footprint = arrowFootprint(angle, 24, 1.4, label);
      const to = clearOfHud(from, edge, footprint, hud, 2, 6);
      const met = hud.filter((b) => boxesMeet(footprint(to.x, to.y), b, 6));
      assert.deepEqual(met, [], `at ${String(degree)} degrees, ${String(label.width)} wide`);
      const onEdge = [to.x === edge.x, to.x === edge.x + edge.width, to.y === edge.y, to.y === edge.y + edge.height].some(Boolean);
      assert.ok(onEdge, `on the edge at ${String(degree)} degrees`);
    }
  }
});

/**
 * The HUD on a phone held sideways, 667x375 with touch, in CSS pixels, at its
 * fullest: the part slots, the minimap, its line and the build as the game
 * draws them online, and a four-row panel (the Alert row too) with three
 * squadmates' cards under it, 30 px each with 3 px between, as the page's
 * style for a short screen lays them out. The panel's 322 px is its widest, not a
 * measured width: the CSS max-width of 300 px, 10 px of padding each side and a
 * 1 px border, as the panel's box is sized by its content.
 */
const HUD_PHONE = {
  panel: { x: 96, y: 96, width: 322, height: 99 },
  cards: { x: 96, y: 201, width: 140, height: 96 },
  gauge: { x: 12, y: 309, width: 396, height: 54 },
  minimap: { x: 505, y: 55, width: 106, height: 118 },
  minimapLine: { x: 541, y: 173, width: 35, height: 7 },
  build: { x: 631, y: 362, width: 31, height: 8 },
};

test('on a phone held sideways, the tightest layout, an edge arrow toward any side, each degree round, clears the HUD and the touch buttons, the ship up or down (#606, after the test of #611)', () => {
  const screen = { width: 667, height: 375, dpr: 1, canRespawn: true, beside: 'Kim', charges: 1, squadron: true, fullscreen: false };
  const edge = arrowEdge(667, 375, 44);
  assert.ok(touchButtons({ ...screen, down: true }).length > touchButtons({ ...screen, down: false }).length, 'a downed ship has more buttons');
  for (const down of [false, true]) {
    const buttons = touchButtons({ ...screen, down });
    const hud = [...Object.values(HUD_PHONE), ...buttons];
    for (const label of [
      { width: 62, height: 16 },
      { width: 110, height: 16 },
    ]) {
      for (let degree = 0; degree < 360; degree++) {
        const angle = (degree * Math.PI) / 180;
        const reach = Math.min(edge.width / 2 / Math.max(Math.abs(Math.cos(angle)), 1e-9), edge.height / 2 / Math.max(Math.abs(Math.sin(angle)), 1e-9));
        const from = { x: 333.5 + Math.cos(angle) * reach, y: 187.5 + Math.sin(angle) * reach, angle };
        const footprint = arrowFootprint(angle, 24, 1.4, label);
        const to = clearOfHud(from, edge, footprint, hud, 2, 6);
        const met = hud.filter((b) => boxesMeet(footprint(to.x, to.y), b, 6));
        assert.deepEqual(met, [], `at ${String(degree)} degrees, ${String(label.width)} wide, ${down ? 'down' : 'flying'}`);
      }
    }
  }
});

test('an edge arrow with nowhere clear, or nothing to clear, stays where it points', () => {
  const edge = arrowEdge(200, 100, 10);
  const at = { x: 100, y: 10, angle: -Math.PI / 2 };
  const footprint = arrowFootprint(at.angle, 5, 1.4, { width: 20, height: 8 });
  assert.deepEqual(clearOfHud(at, edge, footprint, [{ x: 0, y: 0, width: 200, height: 100 }], 2, 0), at, 'the HUD covers it all');
  assert.deepEqual(clearOfHud(at, edge, footprint, [], 2, 0), at);
  assert.deepEqual(clearOfHud(at, edge, footprint, [{ x: 0, y: 0, width: 0, height: 0 }], 2, 0), at, 'a hidden box');
  assert.deepEqual(clearOfHud(at, { x: 0, y: 0, width: 0, height: 0 }, footprint, [{ x: 90, y: 0, width: 20, height: 20 }], 2, 0), at, 'no room for an edge');
  // Each side of the edge: right, bottom and left.
  const block = (x: number, y: number) => [{ x: x - 3, y: y - 3, width: 6, height: 6 }];
  const right = clearOfHud({ x: 190, y: 50, angle: 0 }, edge, footprint, block(190, 50), 2, 0);
  assert.equal(right.x, 190);
  assert.notEqual(right.y, 50);
  const bottom = clearOfHud({ x: 100, y: 90, angle: Math.PI / 2 }, edge, footprint, block(100, 90), 2, 0);
  assert.equal(bottom.y, 90);
  assert.notEqual(bottom.x, 100);
  const left = clearOfHud({ x: 10, y: 50, angle: Math.PI }, edge, footprint, block(10, 50), 2, 0);
  assert.equal(left.x, 10);
  assert.notEqual(left.y, 50);
});

test('a new mission is announced with its reward (#606)', () => {
  assert.deepEqual(missionBanner('D3'), ["Your squadron's mission: clear sector D3", 'Reward: a new part for everyone.']);
});

test('a mission to defend a sector under attack is announced with what we lose (#409, #606)', () => {
  assert.deepEqual(missionBanner('D3', true), ["Your squadron's mission: defend sector D3", 'Stop the enemies, or we lose the sector.']);
});

test("the gold arrow's label says it points at the mission (#606, decision 10)", () => {
  assert.equal(missionArrowLabel('C3'), 'Mission C3');
});

test("the gold arrow stays away while an event's arrow points at the mission's sector (#409, #606)", () => {
  assert.equal(goldArrowSector('D3', undefined), 'D3');
  assert.equal(goldArrowSector('D3', { sector: 'E4' }), 'D3');
  assert.equal(goldArrowSector('E4', { sector: 'E4' }), undefined, 'a mission to defend the sector under attack: only the red arrow');
  assert.equal(goldArrowSector('C4', { sector: 'C4' }), undefined, 'a ship needs help in the mission\'s sector: only the blue arrow');
  assert.equal(goldArrowSector(undefined, { sector: 'E4' }), undefined);
});

test("a sector's faction is its ring's", () => {
  assert.equal(sectorFaction('E4'), 'klaed');
  assert.equal(sectorFaction('D2'), 'nairan');
  assert.equal(sectorFaction('D1'), 'nautolan');
});

test('a finished mission is announced with the part it gave', () => {
  assert.deepEqual(missionCompleteBanner('D3', 'Mega Zapper'), ['Mission complete: sector D3 cleared', 'Reward: Mega Zapper']);
  assert.deepEqual(missionCompleteBanner('D3', undefined), ['Mission complete: sector D3 cleared']);
  assert.deepEqual(missionCompleteBanner('D3', undefined, 'Nobody went down'), ['Mission complete: sector D3 cleared', 'Nobody went down']);
});

test("the background takes each ring's tint, and white off the grid", () => {
  for (const [name, ring] of [[HOME_SECTOR, 0], ['E4', 1], ['D2', 2], ['D1', 3]] as const) {
    const c = sectorCenter(name);
    assert.ok(c !== undefined, name);
    assert.equal(ringTint(c.x, c.y), RING_TINTS[ring], name);
  }
  assert.equal(ringTint(1e6, 1e6), 0xffffff);
});

test('a fade moves each channel toward the target and always arrives', () => {
  assert.equal(fadeColor(0xffffff, 0x8fe0b0, 0), 0xffffff);
  assert.equal(fadeColor(0xffffff, 0x8fe0b0, 1), 0x8fe0b0);
  assert.equal(fadeColor(0x000000, 0xff8000, 0.5), 0x804000);
  let tint = 0xffffff;
  for (let frame = 0; frame < 500 && tint !== 0x8fb4ff; frame++) {
    tint = fadeColor(tint, 0x8fb4ff, 16 / 1500);
  }
  assert.equal(tint, 0x8fb4ff);
});

test('the sectors in a view are those that reach into it', () => {
  const home = sectorName(0, 0) ?? '';
  const view = (x: number, y: number, w: number, h: number): string[] => sectorsInView({ left: x - w / 2, top: y - h / 2, right: x + w / 2, bottom: y + h / 2 });
  assert.deepEqual(view(0, 0, 640, 360), [home]);
  const corner = view(SECTOR_RADIUS, 0, 640, 360);
  assert.equal(corner.length, 3, 'home\'s right corner meets two more');
  assert.ok(corner.includes(home));
  assert.ok(corner.includes(sectorName(ACROSS, -APOTHEM) ?? ''));
  assert.ok(corner.includes(sectorName(ACROSS, APOTHEM) ?? ''));
  assert.deepEqual(view(0, 0, 1e6, 1e6), [...SECTOR_NAMES]);
  assert.deepEqual(view(WORLD_APOTHEM * 3, 0, 640, 360), [], 'none off the grid');
});

test('the news of the first mission on a page waits while an intro screen is open, as on a first visit; later news shows over screens (#606, decision 23)', () => {
  assert.equal(missionNewsWaits(false, true), true, 'the first mission, an intro open');
  assert.equal(missionNewsWaits(false, false), false, 'the first mission, the intro closed');
  assert.equal(missionNewsWaits(true, true), false, 'a later mission, over F1 (decision 15)');
});
