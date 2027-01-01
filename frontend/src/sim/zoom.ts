import { AUTO_LOW_PIXELS, VIEW_HEIGHT, VIEW_WIDTH } from './tuning.ts';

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
 * Auto's lower resolution for a full-resolution canvas of width by height
 * device pixels (#601, decision 6): a whole zoom below the full one, whose
 * canvas comes nearest to 1080p, so every art pixel keeps one size and the
 * view stays the same. Undefined at 1080p or lower, or below zoom 2.
 */
export function autoLowZoom(width: number, height: number): { zoom: number; full: number } | undefined {
  const pixels = width * height;
  const full = Math.floor(Math.min(width / VIEW_WIDTH, height / VIEW_HEIGHT));
  if (pixels <= AUTO_LOW_PIXELS || full < 2) {
    return undefined;
  }
  let zoom = full - 1;
  for (let z = full - 2; z >= 1; z--) {
    if (Math.abs((pixels * z * z) / (full * full) - AUTO_LOW_PIXELS) < Math.abs((pixels * zoom * zoom) / (full * full) - AUTO_LOW_PIXELS)) {
      zoom = z;
    }
  }

  return { zoom, full };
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
