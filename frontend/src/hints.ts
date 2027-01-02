import { HINT_IDS, calloutKind, hasSecondStep, hintPlain, hintText, type HintId, type HintInput, type HintPiece, type PartKind, type ShownHint } from './sim/hints.ts';
import { HINT_BELOW_SHIP } from './sim/tuning.ts';

/** A line in a hint's box: for one input, or for any (undefined), and for the hint's first or second step. */
interface HintLine {
  el: HTMLElement;
  input: HintInput | undefined;
  secondStep: boolean;
}

/** A hint's box on the page, where its callout's part name goes, and its lines. */
interface HintBox {
  el: HTMLElement;
  part: HTMLElement | undefined;
  lines: readonly HintLine[];
}

/**
 * The one-time hints on the page (#410): a hint below the ship, and a new
 * part's callout above its slot. Every box is made here, at boot, with a
 * callout's line for either mouse setting and a hint's for each of its
 * steps, so play only shows one, hides it, names the part and picks the line.
 */
export class HintView {
  private readonly root: HTMLElement | null;
  private readonly boxes = new Map<HintId, HintBox>();
  private input: HintInput;
  private shown: ShownHint | undefined;
  private secondStep = false;
  /** The ids of the hints shown on this page, in order, for the E2E tests. */
  readonly history: HintId[] = [];

  /** pick opens the slot a callout points at, as a click or tap on the callout does; mouseKept is the Mouse setting (#408). */
  constructor(touch: boolean, mouseKept: boolean, pick: (kind: PartKind) => void, doc: Document = document) {
    this.input = touch ? 'touch' : 'mouseFree';
    this.root = doc.querySelector<HTMLElement>('#hud-hints');
    const inputs: readonly HintInput[] = touch ? ['touch'] : ['mouseKept', 'mouseFree'];
    for (const id of HINT_IDS) {
      const box = HintView.box(doc, id, inputs);
      this.root?.append(box.el);
      this.boxes.set(id, box);
    }
    this.setMouseKept(mouseKept);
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

  /** Follows the Mouse setting: while the mouse is kept in the window, a click fires, so a callout offers only its key. */
  setMouseKept(kept: boolean): void {
    if (this.input === 'touch') {
      return;
    }
    this.input = kept ? 'mouseKept' : 'mouseFree';
    for (const box of this.boxes.values()) {
      this.pickLine(box);
    }
  }

  /** Shows hint, or none, with its words for secondStep: whether its first step is done (#606, decision 34). */
  show(hint: ShownHint | undefined, secondStep = false): void {
    if (hint?.id === this.shown?.id && hint?.part === this.shown?.part && secondStep === this.secondStep) {
      return;
    }
    this.secondStep = secondStep;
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
    this.pickLine(box);
    box.el.hidden = false;
    if (this.history.at(-1) !== hint.id) {
      this.history.push(hint.id);
    }
  }

  /** The words of the hint showing, for the E2E tests. */
  get text(): string | undefined {
    return this.shown === undefined ? undefined : hintPlain(hintText(this.shown.id, this.input, this.shown.part, this.secondStep));
  }

  /** Shows the one of box's lines that fits the input and the step. */
  private pickLine(box: HintBox): void {
    const second = this.secondStep && box.lines.some((line) => line.secondStep);
    for (const line of box.lines) {
      line.el.hidden = (line.input !== undefined && line.input !== this.input) || line.secondStep !== second;
    }
  }

  /**
   * A hint's box: "HINT" and its line below the ship, or a callout's title
   * and line above its slot. A hint says the same with either mouse
   * setting, so it gets one line, and one more for a second step; a callout
   * gets one for each of inputs.
   */
  private static box(doc: Document, id: HintId, inputs: readonly HintInput[]): HintBox {
    const kind = calloutKind(id);
    const el = doc.createElement('div');
    el.hidden = true;
    el.dataset.hint = id;
    const lines: HintLine[] = [];
    const addLine = (input: HintInput, secondStep: boolean): void => {
      const line = doc.createElement('span');
      line.className = 'line';
      line.dataset.input = input;
      line.hidden = secondStep;
      line.append(...hintText(id, input, '', secondStep).line.map((piece) => HintView.piece(doc, piece)));
      lines.push({ el: line, input: kind === undefined ? undefined : input, secondStep });
    };
    for (const input of kind === undefined ? inputs.slice(0, 1) : inputs) {
      addLine(input, false);
      if (hasSecondStep(id)) {
        addLine(input, true);
      }
    }
    if (kind === undefined) {
      el.className = 'hud-hint';
      const label = doc.createElement('i');
      label.textContent = 'HINT';
      el.append(label, ...lines.map((line) => line.el));

      return { el, part: undefined, lines };
    }
    el.className = 'hud-callout';
    el.dataset.callout = kind;
    const title = doc.createElement('b');
    const part = doc.createElement('span');
    title.append(hintText(id, inputs[0] ?? 'mouseFree').title ?? '', part);
    el.append(title, ...lines.map((line) => line.el));

    return { el, part, lines };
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
