/**
 * The page's side of fullscreen (#180, #408), as the browser offers it:
 * iPadOS Safari only by its webkit names, an iPhone's Safari not at all. The
 * whole page goes fullscreen, not the canvas, so the HUD stays.
 */
export interface FullscreenDocument {
  documentElement: { requestFullscreen?: () => Promise<void>; webkitRequestFullscreen?: () => void };
  exitFullscreen?: () => Promise<void>;
  webkitExitFullscreen?: () => void;
  fullscreenEnabled?: boolean;
  webkitFullscreenEnabled?: boolean;
  fullscreenElement?: Element | null;
  webkitFullscreenElement?: Element | null;
}

/** Whether the page is fullscreen, or undefined where the browser can't switch. */
export function fullscreenState(doc: FullscreenDocument = document): boolean | undefined {
  if (doc.fullscreenEnabled !== true && doc.webkitFullscreenEnabled !== true) {
    return undefined;
  }

  return (doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null) !== null;
}

/**
 * Switches the page to fullscreen or back, where the browser can. A browser
 * allows it only while handling a click, a tap or a key; a refusal leaves the
 * page as it is.
 */
export function switchFullscreen(on: boolean, doc: FullscreenDocument = document): void {
  const state = fullscreenState(doc);
  if (state === undefined || state === on) {
    return;
  }
  const page = doc.documentElement;
  if (on) {
    if (page.requestFullscreen !== undefined) {
      page.requestFullscreen().catch(() => undefined);
    } else {
      page.webkitRequestFullscreen?.();
    }
  } else if (doc.exitFullscreen !== undefined) {
    doc.exitFullscreen().catch(() => undefined);
  } else {
    doc.webkitExitFullscreen?.();
  }
}

