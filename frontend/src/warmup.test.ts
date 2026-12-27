import assert from 'node:assert/strict';
import { test } from 'node:test';

import { heldLabel } from './net/derelict.ts';
import { mapLegend, mapTitle, missionsLine } from './sim/sectormap.ts';
import { WARM_UP_GLYPHS, warmUpDraws } from './warmup.ts';

const batches = (texturesPerBatch: number): number[] =>
  warmUpDraws(texturesPerBatch).flatMap((d) => (d.kind === 'batch' ? [d.textures] : []));

test('the boot draws a batch of each texture count, up to what the GPU batches', () => {
  assert.deepEqual(batches(16), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
  assert.deepEqual(batches(8), [1, 2, 3, 4, 5, 6, 7, 8]);
});

test('a phone that batches one texture at a time, or a limit below one, still draws one batch', () => {
  assert.deepEqual(batches(1), [1]);
  assert.deepEqual(batches(0), [1]);
});

test("the boot draws the pickups' glow once", () => {
  assert.deepEqual(
    warmUpDraws(16).filter((d) => d.kind === 'glow'),
    [{ kind: 'glow' }],
  );
});

test("the boot measures every character beyond ASCII that the maps' and the labels' texts draw", () => {
  const missions = [
    { squadron: 'Alpha', sector: 'C3', own: true },
    { squadron: 'Beta', sector: 'D4', own: false },
  ];
  const texts = [missionsLine(missions), ...mapLegend(missions, true, true), mapTitle('Void', new Set()), heldLabel(0), heldLabel(2)];
  const beyondAscii = [...new Set(Array.from(texts.join('')).filter((c) => c.charCodeAt(0) > 0x7f))];

  assert.deepEqual(
    beyondAscii.filter((c) => !WARM_UP_GLYPHS.includes(c)),
    [],
  );
});
