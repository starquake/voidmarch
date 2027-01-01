import { STATIC, versioned } from './net/static.ts';
import { introContent, pictureAsset, shareLink, shortIntro, type ControlGroup, type ControlRow, type Fact, type Line } from './sim/intro.ts';

/** The short screen of the first visit, or the long one of F1 and Help (#606). */
export type IntroVersion = 'short' | 'long';

/** How long Copy link says "Copied". */
const COPIED_MS = 2000;

/**
 * The intro screen (#193), in two versions (#606). The short one shows on
 * the first visit, while the game loads (#227): the goal, how to move, aim
 * and fire, and where the rest is. The long one comes from F1 or the Help
 * button, over the running game: every control, how the game works, and the
 * game's link to share. The screens behind it hide until it closes.
 */
export class IntroScreen {
  private readonly doc: Document;
  private readonly form: HTMLFormElement | null;
  private readonly link: HTMLInputElement | null;
  private readonly copy: HTMLButtonElement | null;
  private readonly share: HTMLButtonElement | null;
  private readonly play: HTMLButtonElement | null;
  private readonly closed: (() => void)[] = [];
  private copiedTimer: number | undefined;
  private touch = false;
  /** While the game loads behind it, Play waits and the screen stays (#227, decision 5). */
  private loading = false;
  private version: IntroVersion = 'long';

  constructor(doc: Document = document) {
    this.doc = doc;
    this.form = doc.querySelector<HTMLFormElement>('#intro-form');
    this.link = doc.querySelector<HTMLInputElement>('#intro-link');
    this.copy = doc.querySelector<HTMLButtonElement>('#intro-copy');
    this.share = doc.querySelector<HTMLButtonElement>('#intro-share');
    this.play = doc.querySelector<HTMLButtonElement>('#intro-play');
    // Play is the form's submit button, so Enter plays too.
    this.form?.addEventListener('submit', (event) => {
      event.preventDefault();
      this.hide();
    });
    this.copy?.addEventListener('click', () => {
      this.copyLink();
    });
    this.share?.addEventListener('click', () => {
      this.shareLink();
    });
  }

  get open(): boolean {
    return this.form !== null && !this.form.hidden;
  }

  /** The version showing, or undefined while closed. */
  get shown(): IntroVersion | undefined {
    return this.open ? this.version : undefined;
  }

  /** listener runs each time the screen closes. */
  onClose(listener: () => void): void {
    this.closed.push(listener);
  }

  /**
   * Opens the screen in its version, with the controls of the device,
   * keeping the screens behind it hidden and from taking focus or clicks.
   * While loading, Play waits until ready.
   */
  show(touch: boolean, loading = false, version: IntroVersion = 'long'): void {
    if (this.form === null) {
      return;
    }
    this.touch = touch;
    this.loading = loading;
    this.version = version;
    this.form.dataset.version = version;
    this.fill();
    for (const other of this.doc.querySelectorAll<HTMLElement>('.name-screen')) {
      other.inert = other !== this.form;
    }
    this.form.hidden = false;
    this.form.scrollTop = 0;
    this.focusPlay();
  }

  /** Turns the short screen into the long one, all the keys included, as its last line says F1 does. */
  expand(): void {
    if (this.shown === 'short') {
      this.show(this.touch, this.loading, 'long');
    }
  }

  /** The game is up behind the screen: Play is enabled, and the screen can close. */
  ready(): void {
    if (!this.loading) {
      return;
    }
    this.loading = false;
    this.fillLoading();
    if (this.open) {
      this.focusPlay();
    }
  }

  hide(): void {
    if (!this.open || this.loading || this.form === null) {
      return;
    }
    this.form.hidden = true;
    for (const other of this.doc.querySelectorAll<HTMLElement>('.name-screen')) {
      other.inert = false;
    }
    for (const listener of this.closed) {
      listener();
    }
  }

  /** Enter plays, once it can; on touch there's no keyboard to press it. */
  private focusPlay(): void {
    if (!this.touch && !this.loading) {
      this.play?.focus({ preventScroll: true });
    }
  }

  private fill(): void {
    const touch = this.touch;
    const content = introContent(touch, this.loading);
    const location = this.doc.defaultView?.location;
    this.fillLoading();
    const short = shortIntro(touch);
    this.text('#intro-premise', this.version === 'short' ? short.premise : content.premise);
    this.doc.querySelector('#intro-basics')?.replaceChildren(...short.basics.flatMap((row) => this.row(row)));
    this.text('#intro-more', short.more);
    this.doc.querySelector('#intro-friends')?.replaceChildren(content.friends);
    if (this.link !== null && location !== undefined) {
      this.link.value = shareLink(location);
    }
    this.resetCopy();
    if (this.share !== null) {
      // The share sheet is for phones and tablets, where the browser has one (decision 4).
      this.share.hidden = !touch || typeof this.doc.defaultView?.navigator.share !== 'function';
    }
    this.doc.querySelector('#intro-controls')?.replaceChildren(...content.controls.flatMap((group) => this.group(group)));
    this.doc.querySelector('#intro-how')?.replaceChildren(...content.howItWorks.map((fact) => this.fact(fact)));
  }

  /** What changes once the game is up: the hint, and Play. */
  private fillLoading(): void {
    this.text('#intro-hint', introContent(this.touch, this.loading).hint);
    if (this.play !== null) {
      this.play.disabled = this.loading;
    }
  }

  /** Copies the link and says so for a moment; where the clipboard is out of reach, selects it to copy by hand. */
  private copyLink(): void {
    const link = this.link?.value ?? '';
    const clipboard = this.doc.defaultView?.navigator.clipboard;
    const fallback = (): void => {
      this.link?.focus();
      this.link?.select();
    };
    if (clipboard === undefined) {
      fallback();

      return;
    }
    clipboard.writeText(link).then(() => {
      this.copied();
    }, fallback);
  }

  private copied(): void {
    const view = this.doc.defaultView;
    if (this.copy === null || view === null) {
      return;
    }
    this.copy.textContent = 'Copied';
    this.copy.classList.add('copied');
    view.clearTimeout(this.copiedTimer);
    this.copiedTimer = view.setTimeout(() => {
      this.resetCopy();
    }, COPIED_MS);
  }

  private resetCopy(): void {
    this.doc.defaultView?.clearTimeout(this.copiedTimer);
    this.copiedTimer = undefined;
    if (this.copy !== null) {
      this.copy.textContent = 'Copy link';
      this.copy.classList.remove('copied');
    }
  }

  /** Opens the device's share sheet with the link; closing it unshared is fine. */
  private shareLink(): void {
    const nav = this.doc.defaultView?.navigator;
    nav?.share({ title: 'Voidmarch', url: this.link?.value ?? '' }).catch(() => undefined);
  }

  private text(selector: string, line: Line): void {
    this.doc.querySelector(selector)?.replaceChildren(...this.spans(line));
  }

  private spans(line: Line): (Node | string)[] {
    return line.map(({ text, mark }) => {
      if (mark === undefined) {
        return text;
      }
      const el = this.doc.createElement('b');
      el.textContent = text;

      return el;
    });
  }

  /** A control: keycaps or gold words, and what it does. */
  private row(row: ControlRow): HTMLElement[] {
    const keys = this.doc.createElement('span');
    keys.className = row.style === 'words' ? 'intro-keys words' : 'intro-keys';
    keys.append(
      ...row.keys.map((k) => {
        if (row.style === 'words') {
          return k;
        }
        const cap = this.doc.createElement('kbd');
        cap.textContent = k;

        return cap;
      }),
    );
    const text = this.doc.createElement('span');
    text.textContent = row.text;

    return [keys, text];
  }

  /** A group's header and rows, in the one grid of every group, so the keys and the words each start on one line. */
  private group(group: ControlGroup): HTMLElement[] {
    const title = this.doc.createElement('h2');
    title.textContent = group.title;

    return [title, ...group.rows.flatMap((row) => this.row(row))];
  }

  /** A fact of how it works: its picture, its title, and what it says. */
  private fact(fact: Fact): HTMLElement {
    const li = this.doc.createElement('li');
    const picture = this.doc.createElement('i');
    picture.className = 'intro-picture';
    picture.dataset.kind = fact.picture.kind;
    const asset = pictureAsset(fact.picture);
    if (asset !== undefined) {
      // Decoded at boot with the HUD's pictures (#465), so opening the screen loads nothing.
      picture.style.backgroundImage = `url(${versioned(`${STATIC}assets/${asset}`)})`;
    }
    if (fact.picture.kind === 'arrow' || fact.picture.kind === 'field') {
      picture.style.color = fact.picture.color;
    }
    if (fact.picture.kind === 'hull' && fact.picture.down) {
      picture.dataset.down = '';
    }
    const title = this.doc.createElement('b');
    title.textContent = fact.title;
    const text = this.doc.createElement('span');
    text.textContent = fact.text;
    li.append(picture, title, text);

    return li;
  }
}
