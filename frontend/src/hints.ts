import { HINT_IDS, calloutKind, hintPlain, hintText, type HintId, type HintPiece, type PartKind, type ShownHint } from './sim/hints.ts';
import { HINT_BELOW_SHIP } from './sim/tuning.ts';

/** A hint's box on the page, and where its callout's part name goes. */
interface HintBox {
  el: HTMLElement;
  part: HTMLElement | undefined;
}

/**
 * The one-time hints on the page (#410): a hint below the ship, and a new
 * part's callout above its slot. Every box is made here, at boot, so play
 * only shows one, hides it and names the part.
 */
export class HintView {
  private readonly root: HTMLElement | null;
  private readonly boxes = new Map<HintId, HintBox>();
  private readonly touch: boolean;
  private shown: ShownHint | undefined;
  /** The ids of the hints shown on this page, in order, for the E2E tests. */
  readonly history: HintId[] = [];

  /** pick opens the slot a callout points at, as a click or tap on the callout does. */
  constructor(touch: boolean, pick: (kind: PartKind) => void, doc: Document = document) {
    this.touch = touch;
    this.root = doc.querySelector<HTMLElement>('#hud-hints');
    for (const id of HINT_IDS) {
      const box = HintView.box(doc, id, touch);
      this.root?.append(box.el);
      this.boxes.set(id, box);
    }
    // Like the gauge's slots: the click is the callout's, and doesn't close the list it opens.
    this.root?.addEventListener('pointerdown', (event) => {
      const callout = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-callout]') : null;
      const kind = callout?.dataset.callout;
      if (kind === 'weapon' || kind === 'engine' || kind === 'shield') {
        event.preventDefault();
        event.stopPropagation();
        pick(kind);
      }
    });
  }

  /** Places the hint below the ship, which sits in the middle: cssPerWorld is CSS pixels per world pixel. */
  layout(cssPerWorld: number): void {
    this.root?.style.setProperty('--hint-below', `${String(Math.round(HINT_BELOW_SHIP * cssPerWorld))}px`);
  }

  /** Shows hint, or none. */
  show(hint: ShownHint | undefined): void {
    if (hint?.id === this.shown?.id && hint?.part === this.shown?.part) {
      return;
    }
    if (this.shown !== undefined) {
      const old = this.boxes.get(this.shown.id);
      if (old !== undefined) {
        old.el.hidden = true;
      }
    }
    this.shown = hint;
    if (hint === undefined) {
      return;
    }
    const box = this.boxes.get(hint.id);
    if (box === undefined) {
      return;
    }
    if (box.part !== undefined) {
      box.part.textContent = hint.part;
    }
    box.el.hidden = false;
    if (this.history.at(-1) !== hint.id) {
      this.history.push(hint.id);
    }
  }

  /** The words of the hint showing, for the E2E tests. */
  get text(): string | undefined {
    return this.shown === undefined ? undefined : hintPlain(hintText(this.shown.id, this.touch, this.shown.part));
  }

  /** A hint's box: "HINT" and its line below the ship, or a callout's title and line above its slot. */
  private static box(doc: Document, id: HintId, touch: boolean): HintBox {
    const text = hintText(id, touch);
    const kind = calloutKind(id);
    const el = doc.createElement('div');
    el.hidden = true;
    el.dataset.hint = id;
    const line = doc.createElement('span');
    line.className = 'line';
    line.append(...text.line.map((piece) => HintView.piece(doc, piece)));
    if (kind === undefined) {
      el.className = 'hud-hint';
      const label = doc.createElement('i');
      label.textContent = 'HINT';
      el.append(label, line);

      return { el, part: undefined };
    }
    el.className = 'hud-callout';
    el.dataset.callout = kind;
    const title = doc.createElement('b');
    const part = doc.createElement('span');
    title.append(text.title ?? '', part);
    el.append(title, line);

    return { el, part };
  }

  private static piece(doc: Document, piece: HintPiece): Node {
    if (typeof piece === 'string') {
      return doc.createTextNode(piece);
    }
    const key = doc.createElement('kbd');
    key.textContent = piece.key;

    return key;
  }
}
