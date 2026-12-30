import { moveSelection, type OptionRow } from './sim/options.ts';
import { NOTICE_MS, VOLUME_STEP } from './sim/tuning.ts';

/**
 * How a row was changed: 0 for a click, Enter or Space, -1 for the left
 * arrow and 1 for the right one, which step a volume down and up (#437),
 * or a volume's slider moved to a percent (#438).
 */
export type RowChange = -1 | 0 | 1 | { volume: number };

/** The Copy debug report button's words, and what it says for a while after a click instead of a toast, which the screen can cover (#481). */
export const REPORT_BUTTON = 'Copy debug report';
export const REPORT_BUTTON_COPIED = 'Copied';
export const REPORT_BUTTON_NOT_COPIED = 'Could not copy';

/**
 * The settings screen (#145): F2 opens it over the running game (#408). Up and
 * down pick a row; Enter, Space, left and right change it. A click changes a
 * row, but on Sound and Music, which have a slider, a click beside the slider
 * only picks it (#438). Its last button copies the debug report (#481).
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
    // Keeps focus off the rows, so Enter and Space reach key() alone instead of clicking the focused row too; a slider needs the press to drag.
    this.list?.addEventListener('pointerdown', (event) => {
      if (event.target instanceof HTMLInputElement) {
        this.pick(rowIndex(event.target));
      } else {
        event.preventDefault();
      }
    });
    this.list?.addEventListener('click', (event) => {
      const index = rowIndex(event.target);
      const row = this.rows[index];
      if (row === undefined) {
        return;
      }
      this.selected = index;
      // A click beside a slider, or the end of a drag, only picks the row.
      if (row.volume === undefined) {
        this.change(row, 0);
      } else {
        this.update(this.rows);
      }
    });
    this.list?.addEventListener('input', (event) => {
      const index = rowIndex(event.target);
      const row = this.rows[index];
      if (row !== undefined && event.target instanceof HTMLInputElement) {
        this.selected = index;
        this.change(row, { volume: event.target.valueAsNumber });
      }
    });
    // Tabbing to a slider picks its row too, so the arrows move the slider in focus.
    this.list?.addEventListener('focusin', (event) => {
      this.pick(rowIndex(event.target));
    });
  }

  /** Picks the row at index, if there is one and it isn't picked yet. */
  private pick(index: number): void {
    if (this.rows[index] !== undefined && index !== this.selected) {
      this.selected = index;
      this.update(this.rows);
    }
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

  /** Shows the rows' current values, changing the rows in place so a drag on a slider goes on. */
  update(rows: readonly OptionRow[]): void {
    this.rows = rows;
    const list = this.list;
    if (list === null) {
      return;
    }
    if (!sameRows(list, rows)) {
      list.replaceChildren(...rows.map((row, i) => makeRow(list.ownerDocument, row, i)));
    }
    rows.forEach((row, i) => {
      const element = list.children[i];
      if (element !== undefined) {
        showRow(element, row, i === this.selected);
      }
    });
    // A slider keeps the focus after a press, and would take keys such as Home and End for a row no longer picked.
    const focused = list.ownerDocument.activeElement;
    if (focused instanceof HTMLInputElement && list.contains(focused) && rowIndex(focused) !== this.selected) {
      focused.blur();
    }
    // In a short window the screen scrolls (#221): the arrows bring the picked row into view.
    list.children[this.selected]?.scrollIntoView({ block: 'nearest' });
  }

  hide(): void {
    const focused = this.form?.ownerDocument.activeElement;
    if (focused instanceof HTMLElement && this.form?.contains(focused) === true) {
      focused.blur();
    }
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

/** The index of the row target is in, or NaN outside the rows. */
function rowIndex(target: EventTarget | null): number {
  const row = target instanceof Element ? target.closest<HTMLElement>('[data-row]') : null;

  return Number(row?.dataset.row);
}

/** Whether the list already holds a row for each of rows, in order. */
function sameRows(list: HTMLElement, rows: readonly OptionRow[]): boolean {
  return list.children.length === rows.length && rows.every((row, i) => list.children[i]?.getAttribute('data-id') === row.id);
}

/**
 * A row for the list: a button, or for a volume a slider between its name and
 * its value, in a div that looks the same, since a slider can't be inside a button.
 */
function makeRow(doc: Document, row: OptionRow, index: number): HTMLElement {
  const element = doc.createElement(row.volume === undefined ? 'button' : 'div');
  if (element instanceof HTMLButtonElement) {
    element.type = 'button';
  }
  element.className = row.volume === undefined ? 'settings-row' : 'settings-row volume';
  element.dataset.row = String(index);
  element.dataset.id = row.id;
  const label = doc.createElement('span');
  label.className = 'label';
  label.textContent = row.label;
  const value = doc.createElement('span');
  value.className = 'value';
  if (row.volume === undefined) {
    element.append(label, value);

    return element;
  }
  const slider = doc.createElement('input');
  slider.type = 'range';
  slider.min = '0';
  slider.max = '100';
  slider.step = String(VOLUME_STEP);
  slider.setAttribute('aria-label', row.label);
  element.append(label, slider, value);

  return element;
}

/** Shows row's value and whether it is picked on its element, leaving a slider alone when it already shows the volume. */
function showRow(element: Element, row: OptionRow, selected: boolean): void {
  element.classList.toggle('selected', selected);
  const value = element.querySelector('.value');
  if (value !== null && value.textContent !== row.value) {
    value.textContent = row.value;
  }
  const slider = element.querySelector('input');
  if (slider === null || row.volume === undefined) {
    return;
  }
  if (slider.valueAsNumber !== row.volume) {
    slider.value = String(row.volume);
  }
  slider.setAttribute('aria-valuetext', row.value);
  // Chromium and Safari fill the track up to the thumb from this; Firefox has its own part for it.
  slider.style.setProperty('--fill', `${String(row.volume)}%`);
}
