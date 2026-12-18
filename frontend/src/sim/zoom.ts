import { VIEW_HEIGHT, VIEW_WIDTH } from './tuning.ts';

/**
 * The camera's zoom for a canvas of width by height device pixels, so the
 * VIEW_WIDTH by VIEW_HEIGHT area is always fully in view (#475). Pixel-perfect
 * takes the largest whole number that fits, which keeps every art pixel the
 * same size; off, the area exactly fills the tighter side. Below 1 no whole
 * number fits, so both take the exact fit.
 */
export function viewZoom(width: number, height: number, pixelPerfect: boolean): number {
  const fit = Math.min(width / VIEW_WIDTH, height / VIEW_HEIGHT);

  return pixelPerfect && fit >= 1 ? Math.floor(fit) : fit;
}

/**
 * The camera's zoom for a canvas of width by height pixels. The view comes
 * from the full-resolution canvas, so the Resolution setting changes only the
 * sharpness (#475, decision 3): with cssPixels the canvas has 1 pixel per CSS
 * pixel, and the same view takes the full zoom over devicePixelRatio.
 */
export function sceneZoom(width: number, height: number, devicePixelRatio: number, cssPixels: boolean, pixelPerfect: boolean): number {
  if (!cssPixels) {
    return viewZoom(width, height, pixelPerfect);
  }

  return viewZoom(Math.floor(width * devicePixelRatio), Math.floor(height * devicePixelRatio), pixelPerfect) / devicePixelRatio;
}

/**
 * The crosshair's cell in canvas pixels: about an art pixel, taken as a whole
 * number of CSS pixels and then rounded to whole canvas pixels, so its cells
 * stay even. ratio is canvas pixels per CSS pixel. At a whole-number display
 * ratio it is the same size at both resolutions; at 1.25 or 1.5 it can differ
 * by part of a canvas pixel.
 */
export function crosshairCell(zoom: number, ratio: number): number {
  return Math.max(1, Math.round(Math.max(1, Math.round(zoom / ratio)) * ratio));
}

/** The resolution world text renders at, so it stays crisp at zoom. */
export function textResolution(zoom: number): number {
  return Math.max(1, Math.ceil(zoom));
}
