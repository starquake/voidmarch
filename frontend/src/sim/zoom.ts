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
 * The crosshair's cell in canvas pixels: about an art pixel, in whole CSS
 * pixels so it keeps its size on screen at both resolutions, and in whole
 * canvas pixels so its cells stay even. ratio is canvas pixels per CSS pixel.
 */
export function crosshairCell(zoom: number, ratio: number): number {
  return Math.max(1, Math.round(Math.max(1, Math.round(zoom / ratio)) * ratio));
}

/** The resolution world text renders at, so it stays crisp at zoom. */
export function textResolution(zoom: number): number {
  return Math.max(1, Math.ceil(zoom));
}
