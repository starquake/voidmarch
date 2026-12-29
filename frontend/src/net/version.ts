/**
 * Loads the new client into a page that stayed open across a deploy (#462).
 * The server names the client it serves in each Welcome, and the page carries
 * the name of its own; when they differ, the page reloads, at most once for
 * each id.
 */

/** What a page does with the server's build id. */
export type VersionAction = 'play' | 'wait' | 'reload';

/** What the choice depends on. */
export interface VersionFacts {
  /** The page's build id, empty when it has none. */
  page: string;
  /** The server's, empty when it sends none. */
  server: string;
  /** The id the page last reloaded for: null for none, undefined when the browser refuses storage. */
  reloadedFor: string | null | undefined;
  /** Whether the tab is hidden. */
  hidden: boolean;
}

/**
 * Plays on unless both ids are known and differ, and the page didn't reload
 * for the server's id already: then it reloads, once the tab is visible. With
 * no storage it can't tell, so it plays on rather than risk a reload loop.
 */
export function versionAction({ page, server, reloadedFor, hidden }: VersionFacts): VersionAction {
  if (page === '' || server === '' || page === server || reloadedFor === undefined || reloadedFor === server) {
    return 'play';
  }

  return hidden ? 'wait' : 'reload';
}

/** The sessionStorage key holding the id the page last reloaded for. */
export const RELOADED_KEY = 'voidmarch.reloadedFor';

/** The banner shown before the reload. */
export const NEW_VERSION_BANNER: readonly string[] = ['New version. Loading it now…'];

/** The part of sessionStorage the check uses. */
export interface Remembered {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** What the check needs from the page: its visibility. */
export interface VersionPage {
  readonly visibilityState: DocumentVisibilityState;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
  removeEventListener(type: 'visibilitychange', listener: () => void): void;
}

/** What the check works with. */
export interface VersionCheckOptions {
  /** The page's build id, empty when it has none. */
  build: string;
  page: VersionPage;
  /** The page's sessionStorage; it may throw when the browser refuses it. */
  storage: () => Remembered;
  /** Shows that a new version is coming. */
  announce: () => void;
  /** Reloads the page. */
  reload: () => void;
  /** Calls back after ms. */
  after: (ms: number, callback: () => void) => void;
  /** How long the announcement shows before the reload. */
  noticeMs: number;
}

/**
 * Compares each Welcome's build id with the page's and reloads when they
 * differ: it remembers the id, announces it, and reloads noticeMs later. A
 * hidden tab waits until it is visible, both before the announcement and
 * before the reload.
 */
export class VersionCheck {
  private readonly options: VersionCheckOptions;
  private server = '';
  private reloading = false;
  private listening: (() => void) | undefined;

  constructor(options: VersionCheckOptions) {
    this.options = options;
  }

  /** Takes the server's build id from a Welcome. */
  welcome(server: string): void {
    this.server = server;
    if (!this.reloading) {
      this.decide();
    }
  }

  /** Stops waiting for the tab to show. */
  stop(): void {
    this.unlisten();
  }

  private decide(): void {
    const { build, page } = this.options;
    const action = versionAction({ page: build, server: this.server, reloadedFor: this.reloadedFor(), hidden: page.visibilityState === 'hidden' });
    switch (action) {
      case 'play':
        this.unlisten();

        return;
      case 'wait':
        this.listen(() => {
          this.decide();
        });

        return;
      case 'reload':
        this.unlisten();
        this.start();
    }
  }

  private start(): void {
    try {
      this.options.storage().setItem(RELOADED_KEY, this.server);
    } catch {
      return;
    }
    this.reloading = true;
    this.options.announce();
    this.options.after(this.options.noticeMs, () => {
      this.reloadWhenVisible();
    });
  }

  private reloadWhenVisible(): void {
    if (this.options.page.visibilityState !== 'hidden') {
      this.unlisten();
      this.options.reload();

      return;
    }
    this.listen(() => {
      this.reloadWhenVisible();
    });
  }

  private reloadedFor(): string | null | undefined {
    try {
      return this.options.storage().getItem(RELOADED_KEY);
    } catch {
      return undefined;
    }
  }

  private listen(changed: () => void): void {
    this.unlisten();
    this.listening = changed;
    this.options.page.addEventListener('visibilitychange', changed);
  }

  private unlisten(): void {
    if (this.listening !== undefined) {
      this.options.page.removeEventListener('visibilitychange', this.listening);
      this.listening = undefined;
    }
  }
}
