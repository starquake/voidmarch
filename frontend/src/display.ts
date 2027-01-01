import type { ResolutionSetting } from './settings.ts';
import type { AutoSteps } from './sim/autoquality.ts';
import { autoLowZoom, viewZoom } from './sim/zoom.ts';

/**
 * The resolution the canvas draws at: every device pixel, one pixel per CSS
 * pixel (the player's low, #143), or Auto's lower one (#601, decision 6).
 */
export type DrawnResolution = 'full' | 'low' | 'autoLow';

/** The resolution the canvas draws at for the setting: the player's pick, or on Auto, its lower one once Auto took that step (#601). */
export function drawnResolution(setting: ResolutionSetting, steps: AutoSteps): DrawnResolution {
  if (setting === 'low') {
    return 'low';
  }

  return setting === 'auto' && steps.resolution ? 'autoLow' : 'full';
}

/** The canvas's size and the zooms that show it. */
export interface RenderSize {
  /** The canvas backing store, in canvas pixels. */
  width: number;
  height: number;
  /** The scale manager's zoom that shows the canvas at CSS size: 1 / ratio. */
  zoom: number;
  /** Canvas pixels per CSS pixel, which the HUD is sized by. */
  ratio: number;
  /** The camera's zoom, which shows the view the full resolution shows (#475, decision 3). */
  cameraZoom: number;
}

/**
 * Sizes the canvas for a window of cssWidth by cssHeight. At full resolution
 * every canvas pixel is one device pixel: at fractional scaling (150%) a
 * CSS-sized canvas would be stretched unevenly, giving art pixels of mixed
 * sizes. The view comes from the full-resolution canvas, so the resolution
 * changes only the sharpness.
 */
export function renderSize(cssWidth: number, cssHeight: number, devicePixelRatio: number, resolution: DrawnResolution, pixelPerfect: boolean): RenderSize {
  const dpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1;
  const fullWidth = Math.max(1, Math.floor(cssWidth * dpr));
  const fullHeight = Math.max(1, Math.floor(cssHeight * dpr));
  const fullZoom = viewZoom(fullWidth, fullHeight, pixelPerfect);
  const lower = resolution === 'autoLow' ? autoLowZoom(fullWidth, fullHeight) : undefined;
  if (resolution === 'low') {
    return sized(cssWidth, cssHeight, 1, fullZoom / dpr);
  }
  if (lower === undefined) {
    return { width: fullWidth, height: fullHeight, zoom: 1 / dpr, ratio: dpr, cameraZoom: fullZoom };
  }

  return sized(cssWidth, cssHeight, (dpr * lower.zoom) / lower.full, pixelPerfect ? lower.zoom : (fullZoom * lower.zoom) / lower.full);
}

/** A canvas of ratio canvas pixels per CSS pixel, rounded down so it never overflows the window. */
function sized(cssWidth: number, cssHeight: number, ratio: number, cameraZoom: number): RenderSize {
  // The rounding guard keeps 1440 * 0.75 at 1080, not 1079.
  const fit = (css: number): number => Math.max(1, Math.floor(css * ratio + 1e-6));

  return { width: fit(cssWidth), height: fit(cssHeight), zoom: 1 / ratio, ratio, cameraZoom };
}

/** Where to sample a canvas width by height to tell a black world: a 3x3 grid across its middle, clear of the HUD's corners. */
export function blankSamples(width: number, height: number): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (const fx of [0.3, 0.5, 0.7]) {
    for (const fy of [0.3, 0.5, 0.7]) {
      out.push({ x: Math.floor(width * fx), y: Math.floor(height * fy) });
    }
  }

  return out;
}

/** Whether every sampled RGBA pixel is pure black: nothing drew there. */
export function allBlack(samples: readonly Uint8Array[]): boolean {
  return samples.length > 0 && samples.every((p) => p[0] === 0 && p[1] === 0 && p[2] === 0);
}

/**
 * The whole-number enlargement of small that covers output, per side: the
 * size the bloom doubled its half-size glow to before #234, which can be a
 * pixel larger than the screen on an odd side.
 */
export function enlargedSize(small: { width: number; height: number }, output: { width: number; height: number }): { width: number; height: number } {
  return {
    width: small.width * Math.max(1, Math.round(output.width / small.width)),
    height: small.height * Math.max(1, Math.round(output.height / small.height)),
  };
}
