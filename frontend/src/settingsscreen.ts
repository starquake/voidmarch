import { moveSelection, type OptionRow } from './sim/options.ts';
import { NOTICE_MS } from './sim/tuning.ts';

/**
 * How a row was changed: 0 for a click, Enter or Space, -1 for the left
 * arrow and 1 for the right one, which step a volume down and up (#437).
 */
export type RowChange = -1 | 0 | 1;

/** The Copy debug report button's words, and what it says for a while after a click instead of a toast, which the screen can cover (#481). */
export const REPORT_BUTTON = 'Copy debug report';
export const REPORT_BUTTON_COPIED = 'Copied';
export const REPORT_BUTTON_NOT_COPIED = 'Could not copy';

/**
 * The settings screen (#145): F2 opens it over the running game (#408), and each
 * row changes an option, by a click or by the arrow keys and Enter. Its last
 * button copies the debug report (#481).
 */
export class SettingsScreen {
  private readonly form: HTMLFormElement | null;
  private readonly list: HTMLElement | null;
  private readonly report: HTMLButtonElement | null;
  private readonly change: (row: OptionRow, how: RowChange) => void;
  private reportTimer: number | undefined;
  private rows: readonly OptionRow[] = [];
  private selected = 0;

  /** copyReport copies the debug report, and says whether it worked. */
  constructor(change: (row: OptionRow, how: RowChange) => void, copyReport: () => Promise<boolean>, doc: Document = document) {
    this.change = change;
    this.form = doc.querySelector<HTMLFormElement>('#settings-form');
    this.list = doc.querySelector<HTMLElement>('#settings-rows');
    this.report = doc.querySelector<HTMLButtonElement>('#settings-report');
    this.report?.addEventListener('click', () => {
      void copyReport().then((copied) => {
        this.reported(copied);
      });
    });
    this.form?.addEventListener('submit', (event) => {
      event.preventDefault();
    });
    // Keeps focus off the rows, so Enter and Space reach key() alone instead of clicking the focused row too.
    this.list?.addEventListener('pointerdown', (event) => {
      event.preventDefault();
    });
    this.list?.addEventListener('click', (event) => {
      const button = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-row]') : null;
      const index = Number(button?.dataset.row);
      const row = this.rows[index];
      if (row !== undefined) {
        this.selected = index;
        this.change(row, 0);
      }
    });
  }

  get open(): boolean {
    return this.form !== null && !this.form.hidden;
  }

  /** Opens the screen on its first row. */
  show(rows: readonly OptionRow[]): void {
    this.selected = 0;
    this.update(rows);
    if (this.form !== null) {
      this.form.hidden = false;
    }
  }

  /** Shows the rows' current values. */
  update(rows: readonly OptionRow[]): void {
    this.rows = rows;
    const doc = this.list?.ownerDocument;
    if (doc === undefined) {
      return;
    }
    this.list?.replaceChildren(
      ...rows.map((row, i) => {
        const button = doc.createElement('button');
        button.type = 'button';
        button.className = i === this.selected ? 'settings-row selected' : 'settings-row';
        button.dataset.row = String(i);
        const label = doc.createElement('span');
        label.textContent = row.label;
        const value = doc.createElement('span');
        value.className = 'value';
        value.textContent = row.value;
        button.append(label, value);

        return button;
      }),
    );
    // In a short window the screen scrolls (#221): the arrows bring the picked row into view.
    this.list?.children[this.selected]?.scrollIntoView({ block: 'nearest' });
  }

  hide(): void {
    if (this.form !== null) {
      this.form.hidden = true;
    }
    this.resetReport();
  }

  /** Says on the button whether the report was copied, for a while; not after the screen closed. */
  private reported(copied: boolean): void {
    const view = this.report?.ownerDocument.defaultView;
    if (!this.open || this.report === null || view === null || view === undefined) {
      return;
    }
    this.report.textContent = copied ? REPORT_BUTTON_COPIED : REPORT_BUTTON_NOT_COPIED;
    this.report.classList.toggle('copied', copied);
    view.clearTimeout(this.reportTimer);
    this.reportTimer = view.setTimeout(() => {
      this.resetReport();
    }, NOTICE_MS);
  }

  private resetReport(): void {
    this.report?.ownerDocument.defaultView?.clearTimeout(this.reportTimer);
    this.reportTimer = undefined;
    if (this.report !== null) {
      this.report.textContent = REPORT_BUTTON;
      this.report.classList.remove('copied');
    }
  }

  /** Handles a key while open: up and down pick a row, Enter and Space change it, and left and right change it that way. Returns whether the key was the screen's. */
  key(event: KeyboardEvent): boolean {
    switch (event.code) {
      case 'ArrowUp':
      case 'ArrowDown':
        event.preventDefault();
        this.selected = moveSelection(this.selected, event.code === 'ArrowUp' ? -1 : 1, this.rows.length);
        this.update(this.rows);

        return true;
      case 'Enter':
      case 'Space':
      case 'ArrowLeft':
      case 'ArrowRight': {
        event.preventDefault();
        const row = this.rows[this.selected];
        if (row !== undefined) {
          this.change(row, event.code === 'ArrowLeft' ? -1 : event.code === 'ArrowRight' ? 1 : 0);
        }

        return true;
      }
      default:
        return false;
    }
  }
}
