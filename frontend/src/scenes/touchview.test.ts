import assert from 'node:assert/strict';
import { test } from 'node:test';

import type Phaser from 'phaser';

import { TouchControls, type ButtonRect } from '../sim/touch.ts';
import { TouchView } from './touchview.ts';

/** A stand-in for Phaser's Text that counts its redraws, as Phaser 4.3 does them: setText and setFontSize only on a change, setColor always. */
class FakeText {
  text = '';
  style = { color: '#fff', fontSize: '16px' };
  redraws = 0;

  setText(text: string): this {
    if (text !== this.text) {
      this.text = text;
      this.redraws++;
    }

    return this;
  }

  setFontSize(px: number): this {
    if (`${String(px)}px` !== this.style.fontSize) {
      this.style.fontSize = `${String(px)}px`;
      this.redraws++;
    }

    return this;
  }

  setColor(color: string): this {
    this.style.color = color;
    this.redraws++;

    return this;
  }

  setOrigin(): this {
    return this;
  }

  setDepth(): this {
    return this;
  }

  setVisible(): this {
    return this;
  }

  setPosition(): this {
    return this;
  }
}

/** A Graphics whose drawing calls all chain and draw nothing. */
const graphics = new Proxy(
  {},
  {
    get: (_target, _name, receiver: unknown) => () => receiver,
  },
);

function fakeScene(texts: FakeText[]): Phaser.Scene {
  return {
    add: {
      graphics: () => graphics,
      text: () => {
        const text = new FakeText();
        texts.push(text);

        return text;
      },
    },
  } as unknown as Phaser.Scene;
}

const fullscreen = (label: string, gold = false): ButtonRect => ({ button: 'fullscreen', label, x: 10, y: 10, width: 80, height: 20, gold });

test('a button label is drawn again only when its words, size or color change, not on every frame (#481)', () => {
  const texts: FakeText[] = [];
  const view = new TouchView(fakeScene(texts), () => undefined);
  const controls = new TouchControls();
  view.draw(controls, [fullscreen('Fullscreen')], 1);
  const label = texts[0];
  assert.ok(label !== undefined);
  const first = label.redraws;
  for (let frame = 0; frame < 10; frame++) {
    view.draw(controls, [fullscreen('Fullscreen')], 1);
  }
  assert.equal(label.redraws, first, 'ten frames of the same switch draw nothing again');

  view.draw(controls, [fullscreen('Windowed')], 1);
  assert.equal(label.redraws, first + 1, 'new words');
  view.draw(controls, [fullscreen('Windowed', true)], 1);
  assert.equal(label.redraws, first + 2, 'a new color');
  view.draw(controls, [fullscreen('Windowed', true)], 2);
  assert.equal(label.redraws, first + 3, 'a new size');
});
