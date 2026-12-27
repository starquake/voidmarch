import assert from 'node:assert/strict';
import { test } from 'node:test';

import { FrontDoor } from './frontdoor.ts';
import type { IntroScreen } from './introscreen.ts';
import { LoadProgress } from './sim/loading.ts';

/** The parts of an element the loading strip writes. */
class FakeElement {
  textContent = '';
  hidden = true;
  className = '';
  readonly style = { width: '' };
  readonly attributes = new Map<string, string>();
  children: FakeElement[] = [];

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }

  replaceChildren(...children: FakeElement[]): void {
    this.children = children;
  }
}

/** A page with the strip's elements, as index.html has them. */
function fakePage(): { doc: Document; byId: (id: string) => FakeElement } {
  const elements = new Map(
    ['loading-strip', 'loading-what', 'loading-count', 'loading-percent', 'loading-bar', 'loading-fill', 'loading-categories'].map((id) => [
      id,
      new FakeElement(),
    ]),
  );
  elements.get('loading-bar')?.setAttribute('aria-valuenow', '0');
  const classes = new Set<string>();
  const doc = {
    querySelector: (selector: string) => elements.get(selector.replace(/^#/, '')) ?? null,
    createElement: () => new FakeElement(),
    documentElement: {
      classList: {
        add: (name: string) => classes.add(name),
        remove: (name: string) => classes.delete(name),
      },
    },
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  };
  const byId = (id: string): FakeElement => {
    const element = elements.get(id);
    assert.ok(element !== undefined, id);

    return element;
  };

  return { doc: doc as unknown as Document, byId };
}

const intro = { show: () => undefined, ready: () => undefined } as unknown as IntroScreen;

const door = (doc: Document): FrontDoor =>
  new FrontDoor(intro, new LoadProgress(new Map([['/static/js/main.js', 100]]), new Map([['music-ending', 100]])), doc);

test('while bytes come in, the strip shows the number, and the bar its value and width', () => {
  const { doc, byId } = fakePage();
  const d = door(doc);
  d.enter(false, false);
  d.codeLoaded();
  d.advance('music-ending', 0.5);
  assert.equal(byId('loading-strip').hidden, false);
  assert.equal(byId('loading-what').textContent, 'Loading music');
  assert.equal(byId('loading-count').hidden, false);
  assert.equal(byId('loading-percent').textContent, '75%');
  assert.equal(byId('loading-bar').attributes.get('aria-valuenow'), '75');
  assert.equal(byId('loading-fill').style.width, '75%');
});

test('once every byte is in, the strip says Getting ready with a full bar, no number and no value (#521)', () => {
  const { doc, byId } = fakePage();
  const d = door(doc);
  d.enter(false, false);
  d.codeLoaded();
  d.advance('music-ending', 0.5);
  d.advance('music-ending', 1);
  assert.equal(byId('loading-what').textContent, 'Getting ready');
  assert.equal(byId('loading-count').hidden, true, 'the number and its dot go');
  assert.equal(byId('loading-bar').attributes.has('aria-valuenow'), false, 'a screen reader hears no value while nothing is counted');
  assert.equal(byId('loading-fill').style.width, '100%');
  assert.deepEqual(
    byId('loading-categories').children.map((li) => `${li.textContent}:${li.className}`),
    ['Ships:done', 'Enemies:done', 'Space:done', 'Sounds:done', 'Music:done'],
  );

  d.loaded('music-ending');
  assert.equal(byId('loading-what').textContent, 'Getting ready');
  assert.equal(byId('loading-count').hidden, true);
  d.start();
  assert.equal(byId('loading-strip').hidden, true);
});

test('downloaded resolves once every byte is in, before the files are made ready, without the strip (#560)', async () => {
  const { doc } = fakePage();
  const d = door(doc);
  let downloaded = false;
  void d.downloaded.then(() => {
    downloaded = true;
  });
  d.advance('music-ending', 1);
  await Promise.resolve();
  assert.equal(downloaded, false, "the game's code is still to run");

  d.codeLoaded();
  await Promise.resolve();
  assert.equal(downloaded, true);
});
