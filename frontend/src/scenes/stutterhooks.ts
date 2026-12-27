import Phaser from 'phaser';

import { textureName, type AnimationFrameEntry, type StutterRecorder } from '../stutters.ts';

/** The recorder Phaser's texts report to; the hook on their prototype is made once. */
let textRecorder: StutterRecorder | undefined;

/** Counts each text Phaser draws again, by its size: drawing re-renders its canvas and sends it to the GPU (#481). */
function hookTexts(recorder: StutterRecorder): void {
  const hooked = textRecorder !== undefined;
  textRecorder = recorder;
  if (hooked) {
    return;
  }
  const proto = Phaser.GameObjects.Text.prototype;
  const updateText = Reflect.get<Phaser.GameObjects.Text, 'updateText'>(proto, 'updateText');
  proto.updateText = function (this: Phaser.GameObjects.Text): Phaser.GameObjects.Text {
    const text = updateText.call(this);
    // Its size only, never its words: the report is pasted on a public ticket, and a label can be a player's name.
    textRecorder?.mark(`text ${String(Math.round(this.width))}x${String(Math.round(this.height))}`);

    return text;
  };
}

/** Counts the GL calls that send a texture to the GPU or build a shader. */
function hookGl(gl: WebGLRenderingContext, recorder: StutterRecorder): void {
  const methods = gl as unknown as Record<string, (...args: unknown[]) => unknown>;
  const count = (name: string, what: string): void => {
    const original = methods[name];
    if (original === undefined) {
      return;
    }
    methods[name] = (...args: unknown[]): unknown => {
      recorder.mark(what);

      return original.apply(gl, args);
    };
  };
  count('texImage2D', 'upload');
  count('texSubImage2D', 'upload');
  count('createProgram', 'shader');
}

/**
 * Feeds the stutter recorder what happens in each frame that a long frame
 * could come from (#481): texts drawn again, textures sent to the GPU,
 * shaders built, game objects and textures added, and the browser's own
 * account of a slow frame where it gives one. It also tells the recorder
 * when the page is hidden.
 */
export function hookStutters(scene: Phaser.Scene, recorder: StutterRecorder): void {
  hookTexts(recorder);
  const renderer = scene.renderer;
  if (renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer) {
    hookGl(renderer.gl, recorder);
  }
  scene.sys.events.on(Phaser.Scenes.Events.ADDED_TO_SCENE, (object: Phaser.GameObjects.GameObject) => {
    recorder.mark(`add ${object.type}`);
  });
  scene.textures.on(Phaser.Textures.Events.ADD, (key: string, texture: Phaser.Textures.Texture) => {
    recorder.mark(`texture ${textureName(key, texture instanceof Phaser.Textures.CanvasTexture)}`);
  });
  document.addEventListener('visibilitychange', () => {
    recorder.setHidden(document.hidden);
  });
  if (typeof PerformanceObserver !== 'undefined' && PerformanceObserver.supportedEntryTypes.includes('long-animation-frame')) {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        recorder.slowFrame(entry as unknown as AnimationFrameEntry);
      }
    }).observe({ type: 'long-animation-frame' });
  }
}
