import type { IntroScreen } from './introscreen.ts';
import type { LoadProgress, LoadView } from './sim/loading.ts';

/** The loading strip (#227): what is loading and how far it got, docked at the bottom of the screen. */
class LoadingStrip {
  private readonly doc: Document;
  private readonly strip: HTMLElement | null;
  private readonly what: HTMLElement | null;
  /** The number with the dot before it, which go together. */
  private readonly count: HTMLElement | null;
  private readonly percent: HTMLElement | null;
  private readonly bar: HTMLElement | null;
  private readonly fill: HTMLElement | null;
  private readonly categories: HTMLElement | null;
  private shown = '';

  constructor(doc: Document) {
    this.doc = doc;
    this.strip = doc.querySelector('#loading-strip');
    this.what = doc.querySelector('#loading-what');
    this.count = doc.querySelector('#loading-count');
    this.percent = doc.querySelector('#loading-percent');
    this.bar = doc.querySelector('#loading-bar');
    this.fill = doc.querySelector('#loading-fill');
    this.categories = doc.querySelector('#loading-categories');
  }

  show(view: LoadView): void {
    if (this.strip === null) {
      return;
    }
    // Every chunk of a download asks; most change nothing on screen.
    const shown = JSON.stringify(view);
    if (shown === this.shown && !this.strip.hidden) {
      return;
    }
    this.shown = shown;
    if (this.what !== null) {
      this.what.textContent = view.label;
    }
    if (this.count !== null) {
      this.count.hidden = view.percent === undefined;
    }
    if (view.percent === undefined) {
      // Nothing is counted any more, so the bar is full and has no value.
      this.bar?.removeAttribute('aria-valuenow');
    } else {
      if (this.percent !== null) {
        this.percent.textContent = `${String(view.percent)}%`;
      }
      this.bar?.setAttribute('aria-valuenow', String(view.percent));
    }
    if (this.fill !== null) {
      this.fill.style.width = `${String(view.percent ?? 100)}%`;
    }
    this.categories?.replaceChildren(
      ...view.categories.map((c) => {
        const li = this.doc.createElement('li');
        li.className = c.state;
        li.textContent = c.name;

        return li;
      }),
    );
    this.strip.hidden = false;
    // The intro makes room for it.
    this.doc.documentElement.classList.add('loading');
  }

  hide(): void {
    if (this.strip !== null) {
      this.strip.hidden = true;
    }
    this.doc.documentElement.classList.remove('loading');
  }
}

/**
 * The screens before the game, one at a time (#227): the name screen while
 * everything loads behind it, then the intro on a first visit with the
 * loading strip under it, or the strip alone, until the game is up. It
 * starts in the entry module, before the game's code is in (decision 8).
 */
export class FrontDoor {
  private readonly doc: Document;
  private readonly progress: LoadProgress;
  private readonly strip: LoadingStrip;
  private readonly intro: IntroScreen;
  private entered = false;
  private started = false;
  /** Resolves once every byte is in (#560), when the strip says Getting ready. */
  readonly downloaded: Promise<void>;
  private markDownloaded: (() => void) | undefined;

  /** Until the game is up, F1 has nothing to toggle, and some browsers would open their own help. */
  private readonly keepHelpClosed = (event: KeyboardEvent): void => {
    if (event.code === 'F1') {
      event.preventDefault();
      this.intro.expand();
    }
  };

  /** progress: everything loaded before play, the game's code included, by bytes. */
  constructor(intro: IntroScreen, progress: LoadProgress, doc: Document = document) {
    this.doc = doc;
    this.progress = progress;
    this.strip = new LoadingStrip(doc);
    this.intro = intro;
    this.downloaded = new Promise((resolve) => {
      this.markDownloaded = resolve;
    });
    doc.addEventListener('keydown', this.keepHelpClosed);
  }

  /** Part of a file is in, as a fraction of it. */
  advance(key: string, fraction: number): void {
    this.progress.advance(key, fraction);
    this.draw();
  }

  /** Part of a file is in, as the bytes a stream delivered so far. */
  receive(key: string, bytes: number): void {
    this.progress.receive(key, bytes);
    this.draw();
  }

  /** A file is in, or failed. */
  loaded(key: string): void {
    this.progress.finish(key);
    this.draw();
  }

  /** The game's code runs: the strip names the categories from now on. */
  codeLoaded(): void {
    this.progress.finishCode();
    this.draw();
  }

  /** Past the name screen: the intro on a first visit, and the strip until the game is up. */
  enter(showIntro: boolean, touch: boolean): void {
    this.entered = true;
    if (showIntro) {
      this.intro.show(touch, !this.started, 'short');
    }
    this.draw();
  }

  /** The game is up: the strip goes, and the intro can be closed. */
  start(): void {
    this.started = true;
    this.doc.removeEventListener('keydown', this.keepHelpClosed);
    this.strip.hide();
    this.intro.ready();
  }

  private draw(): void {
    if (this.markDownloaded !== undefined && this.progress.downloaded) {
      this.markDownloaded();
      this.markDownloaded = undefined;
    }
    if (this.entered && !this.started) {
      this.strip.show(this.progress.view());
    }
  }
}
