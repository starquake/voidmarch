import { captainFacesUrl } from './pageimages.ts';
import { MOODS } from './sim/captains.ts';
import type { Talking } from './sim/captaintalk.ts';

/** The gap between the box and the gauge beside it, and the one to anything else, in CSS pixels; and the least to the screen's edge. */
const BESIDE_PX = 28;
const GAP_PX = 8;
const EDGE_PX = 12;
/** Above the gauge the box ends this share of the screen's width from the right, for the right thumb. */
const RIGHT_THUMB = 0.25;

/** The gauge's place: its right edge, its height, and how far it is from the screen's bottom. */
interface GaugePlace {
  right: number;
  height: number;
  below: number;
}

/** What the box keeps clear of. */
export interface Around {
  gauge: GaugePlace;
  /** The squadmates' cards: their right edge, and how far their lowest is from the screen's bottom. */
  cards: { right: number; above: number };
  /** The left edge of the panel in the middle while the ship is down, when the gauge is hidden. */
  downPanel: number | undefined;
}

/** Where the box goes, as distances from the screen's left and bottom, and its width. */
export interface BoxPlace {
  left: number;
  bottom: number;
  width: number;
}

/**
 * The place of a box of width and height (#417): beside the gauge, or above
 * it where a screen of screenWidth has no room, as far from the left thumb
 * as the right one allows. Cards that reach down to it narrow it. While the
 * ship is down, it takes the hidden gauge's place.
 */
export function boxPlace({ gauge, cards, downPanel }: Around, { width, height }: { width: number; height: number }, screenWidth: number): BoxPlace {
  if (downPanel !== undefined) {
    return { left: EDGE_PX, bottom: gauge.below, width: Math.min(width, downPanel - GAP_PX - EDGE_PX) };
  }
  const beside = gauge.right + BESIDE_PX;
  if (beside + width + EDGE_PX <= screenWidth) {
    return { left: beside, bottom: gauge.below, width };
  }
  const bottom = gauge.below + gauge.height + GAP_PX;
  const right = screenWidth * (1 - RIGHT_THUMB);
  const left = Math.max(EDGE_PX, right - width);
  if (cards.above >= bottom + height + GAP_PX || cards.right <= left) {
    return { left, bottom, width };
  }
  const pushed = cards.right + GAP_PX;

  return { left: pushed, bottom, width: Math.min(width, right - pushed) };
}

/** The captain's box on the page (#417): the face, who talks, and the line, whose letters come with the babble. It takes no input. */
export class CaptainBox {
  private readonly root: HTMLElement | null;
  private readonly gauge: HTMLElement | null;
  private readonly cards: HTMLElement | null;
  private readonly face: HTMLElement | null;
  private readonly who: HTMLElement | null;
  private readonly title: HTMLElement | null;
  private readonly said: HTMLElement | null;
  private readonly rest: HTMLElement | null;
  private line: Talking['line'] | undefined;
  private letters = 0;
  private visible = false;
  private changed = false;
  private downPanel: number | undefined;
  /** Where the gauge was when it last showed: it hides while the ship is down. */
  private gaugePlace: GaugePlace = { right: 0, height: 0, below: EDGE_PX };
  /** The lines shown on this page, in order, for the E2E tests. */
  readonly history: string[] = [];

  constructor(doc: Document = document) {
    this.root = doc.querySelector<HTMLElement>('#captain');
    this.gauge = doc.querySelector<HTMLElement>('#hud-gauge');
    this.cards = doc.querySelector<HTMLElement>('#hud-cards');
    this.face = doc.querySelector<HTMLElement>('#captain-face');
    this.who = doc.querySelector<HTMLElement>('#captain-who');
    this.title = doc.querySelector<HTMLElement>('#captain-title');
    this.said = doc.querySelector<HTMLElement>('#captain-said');
    this.rest = doc.querySelector<HTMLElement>('#captain-rest');
    this.face?.style.setProperty('--faces', `url(${captainFacesUrl()})`);
  }

  /**
   * Shows talking, or hides the box when undefined, and while covered by a
   * screen; downPanel is the left edge of the panel a downed ship has. Call it
   * once the gauge shows or hides, which the box's place follows.
   */
  show(talking: Talking | undefined, covered: boolean, downPanel: number | undefined): void {
    if (this.root === null) {
      return;
    }
    const started = talking !== undefined && (talking.line !== this.line || !this.visible);
    if (talking !== undefined && talking.line !== this.line) {
      this.history.push(`${talking.line.who}: ${talking.line.text}`);
      this.setLine(this.root, talking);
    }
    this.line = talking?.line;
    if (talking !== undefined && talking.letters !== this.letters) {
      this.setLetters(talking);
    }
    const visible = talking !== undefined && !covered;
    if (visible !== this.visible) {
      this.visible = visible;
      this.root.hidden = !visible;
      this.changed = true;
    }
    const moves = started || downPanel !== this.downPanel;
    this.downPanel = downPanel;
    if (moves) {
      this.changed ||= visible;
      this.layout();
    }
  }

  /** Puts the box where the gauge leaves room for it. */
  layout(): void {
    const gauge = this.gauge?.getBoundingClientRect();
    if (gauge !== undefined && gauge.width > 0) {
      this.gaugePlace = { right: gauge.right, height: gauge.height, below: window.innerHeight - gauge.bottom };
    }
    if (this.root === null || !this.visible) {
      return;
    }
    const cards = this.cards?.getBoundingClientRect();
    const around = {
      gauge: this.gaugePlace,
      cards: cards === undefined || cards.width === 0 ? { right: 0, above: Infinity } : { right: cards.right, above: window.innerHeight - cards.bottom },
      downPanel: this.downPanel,
    };
    // Its own size again, before this place.
    this.root.style.width = '';
    const { left, bottom, width } = boxPlace(around, { width: this.root.offsetWidth, height: this.root.offsetHeight }, window.innerWidth);
    this.root.classList.toggle('down', this.downPanel !== undefined);
    this.root.style.left = `${String(left)}px`;
    this.root.style.bottom = `${String(bottom)}px`;
    this.root.style.width = `${String(width)}px`;
  }

  /** Whether the box showed or hid since the last call, for the edge arrows that keep clear of it. */
  takeShown(): boolean {
    const { changed } = this;
    this.changed = false;

    return changed;
  }

  /** The box as shown, for the E2E tests. */
  get current(): { who: string; text: string; letters: number; mood: string } | undefined {
    const { line } = this;

    return line === undefined || !this.visible ? undefined : { who: line.who, text: line.text, letters: this.letters, mood: line.mood };
  }

  private setLine(root: HTMLElement, talking: Talking): void {
    const { line } = talking;
    root.dataset.fleet = line.fleet;
    if (this.face !== null) {
      this.face.style.setProperty('--column', String(MOODS.indexOf(line.mood)));
      this.face.style.setProperty('--row', String(line.row));
    }
    if (this.who !== null && this.title !== null) {
      const comma = line.who.indexOf(',');
      this.who.textContent = line.who.slice(0, comma);
      this.title.textContent = line.who.slice(comma);
    }
    this.setLetters(talking);
  }

  /** The letters still to come keep their place, so the line doesn't move as it grows. */
  private setLetters({ line, letters }: Talking): void {
    this.letters = letters;
    if (this.said !== null && this.rest !== null) {
      this.said.textContent = line.text.slice(0, letters);
      this.rest.textContent = line.text.slice(letters);
    }
  }
}
