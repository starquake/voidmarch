import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';

import ts from 'typescript';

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

/** Characters beyond ASCII in the sources that only the page's own text shows, never a canvas, so the boot needn't measure them. */
const PAGE_ONLY_GLYPHS: Readonly<Record<string, string>> = {
  '–': 'the standings table marks no shots with it (sim/standings.ts)',
};

/** The game's own sources: no generated code and no tests. */
function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === 'gen' ? [] : sources(path);
    }

    return entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts') ? [path] : [];
  });
}

/** The characters beyond ASCII in a source's string and template literals, as "character file". */
function glyphsIn(file: string, text: string): string[] {
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      for (const character of node.text) {
        if (character.charCodeAt(0) > 0x7f) {
          found.push(`${character} ${file}`);
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false));

  return found;
}

test('the scan finds a character beyond ASCII in a string or a template, and none in a comment', () => {
  const source = "// → in a comment\nconst a = 'x → y';\nconst b = `${a} ■ z`;";
  assert.deepEqual(glyphsIn('a.ts', source), ['→ a.ts', '■ a.ts']);
});

test('the boot measures every character beyond ASCII that a text of the game can draw', () => {
  const root = import.meta.dirname;
  const found = new Set(sources(root).flatMap((path) => glyphsIn(relative(root, path), readFileSync(path, 'utf8'))));
  assert.ok(found.has(`→ ${join('sim', 'sectormap.ts')}`), 'the scan reads the sources');
  const missing = [...found].filter((f) => {
    const character = f.split(' ')[0] ?? '';

    return !WARM_UP_GLYPHS.includes(character) && !(character in PAGE_ONLY_GLYPHS);
  });

  assert.deepEqual(missing, []);
});
