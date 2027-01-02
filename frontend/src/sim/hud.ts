/** The HUD (#91): the ship's gauge, the panel's rows and the toasts, worked out from the game's state. */
import { MAX_DAMAGE, MAX_RESPAWN_CHARGES } from './rules.gen.ts';
import { NOTICE_MS } from './tuning.ts';

/** Filled pips out of all of them. */
export interface Pips {
  on: number;
  of: number;
}

/** The hull's pips: one per hit the ship can still take before it goes down. */
export function hullPips(damage: number): Pips {
  return { on: Math.min(MAX_DAMAGE, Math.max(0, MAX_DAMAGE - Math.floor(damage))), of: MAX_DAMAGE };
}

/** The shield's pips: one per whole charge, out of the shield's strength. */
export function shieldPips(shield: number, strength: number): Pips {
  return { on: Math.min(strength, Math.max(0, Math.floor(shield))), of: strength };
}

/** REJOIN's pips (#525): one per respawn charge held, out of the most a player holds; none offline, where there are no charges. */
export function rejoinPips(charges: number, online: boolean): Pips | undefined {
  return online ? { on: Math.min(MAX_RESPAWN_CHARGES, Math.max(0, Math.floor(charges))), of: MAX_RESPAWN_CHARGES } : undefined;
}

/** A notice for the toasts (a rescue, a squadron move) and when it ends (#91). */
export interface Notice {
  text: string;
  untilMs: number;
}

/** A notice with a time of its own to stay, in place of NOTICE_MS. */
export interface TimedNotice {
  text: string;
  ms: number;
}

/** A notice shown from nowMs, for NOTICE_MS unless it has a time of its own. */
export function startNotice(notice: string | TimedNotice, nowMs: number): Notice {
  const { text, ms } = typeof notice === 'string' ? { text: notice, ms: NOTICE_MS } : notice;

  return { text, untilMs: nowMs + ms };
}

/** The notice's text while it lasts at nowMs, so the toast fades when it ends. */
export function noticeAt(notice: Notice | undefined, nowMs: number): string | undefined {
  return notice !== undefined && nowMs < notice.untilMs ? notice.text : undefined;
}

/** One row of the panel: a label and what it says, and whether it's an alert. */
export interface PanelRow {
  label: string;
  value: string;
  alert: boolean;
}

/** What the panel shows, as the scene knows it; undefined or empty leaves a row out. */
export interface PanelState {
  /** The squadron's name; the cards under the panel name its players (#526). */
  squadron: string | undefined;
  /** The sector the ship is in, and what it is: "D4", "home". */
  sector: { name: string; state: string } | undefined;
  mission: string | undefined;
  /** The sector under attack, which a mission there defends (#409). */
  attack: string | undefined;
  /** A world event's line, "E4 under attack · 6:34", or empty. */
  event: string;
}

/** The panel's rows, each labelled, in the mockup's order. */
export function panelRows(state: PanelState): PanelRow[] {
  const rows: PanelRow[] = [];
  const row = (label: string, value: string, alert = false): void => {
    rows.push({ label, value, alert });
  };
  if (state.squadron !== undefined) {
    row('Squadron', state.squadron);
  }
  if (state.sector !== undefined) {
    const { name, state: what } = state.sector;
    row("You're in", what === 'home' ? `${name}, the home sector` : what === 'unknown' ? name : `${name}, ${what}`);
  }
  if (state.mission !== undefined && state.mission !== '') {
    row('Mission', `${state.mission === state.attack ? 'Defend' : 'Clear'} sector ${state.mission}`);
  }
  if (state.event !== '') {
    row('Alert', state.event, true);
  }

  return rows;
}

/** The space between the down panel's choices on one line. */
const DOWN_PANEL_GAP = '      ';

/** What the "You're down" panel (#47) says, as the scene knows it. */
export interface DownPanelState {
  canRespawn: boolean;
  /** Seconds until the player may respawn. */
  wait: number;
  /** The squadmate to respawn beside, if one is up. */
  beside: string | undefined;
  /** The respawn charges left: J needs one (#433). */
  charges: number;
  /** Whether the touch buttons stand in for the keys. */
  touch: boolean;
  /** Whether the player is in a squadron they can switch from (#45). */
  squadron: boolean;
}

/** The "You're down" panel's text: how to get back, and C to switch squadron, which is a button on touch (#45). */
export function downPanelText(state: DownPanelState): string {
  const respawn = state.canRespawn
    ? state.touch
      ? ['respawn with a button above']
      : ['[H] respawn at home', ...(state.beside === undefined || state.charges <= 0 ? [] : [`[J] respawn beside ${state.beside} (${String(state.charges)} left)`])]
    : [`respawn in ${String(Math.ceil(state.wait))} s`];
  // On one line with the respawns, so the panel keeps its height on a short window.
  const choices = [...respawn, ...(state.squadron && !state.touch ? ['[C] switch squadron'] : [])].join(DOWN_PANEL_GAP);

  // The gray J line goes under the panel in place of the blank line, so a short window still fits it.
  const gap = downPanelHint(state) === undefined ? [''] : [];

  return ["You're down", ...gap, choices, 'or wait: a friend next to you brings you back'].join('\n');
}

/** The gray line under the down panel while J has no respawn charge to use: how to earn one (#433); undefined otherwise. */
export function downPanelHint(state: DownPanelState): string | undefined {
  if (state.touch || !state.canRespawn || state.beside === undefined || state.charges > 0) {
    return undefined;
  }

  return `[J] respawn beside ${state.beside}: save a ship first`;
}

/** Bottom right: the keys to the intro screen, which lists the rest (#193), and the settings. */
export const SHORT_KEY_HINT = 'F1 help · F2 settings';

/** The short hint with the key for the browser's own fullscreen (#675). On a Mac, F11 shows the desktop instead. */
export function keyHint(userAgent: string): string {
  return `${SHORT_KEY_HINT} · ${userAgent.includes('Macintosh') ? 'Ctrl+Cmd+F' : 'F11'} fullscreen`;
}

/** The connection's toast, which stays up while the game isn't online; undefined when it is. */
export function connectionToast(status: string | undefined): string | undefined {
  switch (status) {
    case undefined:
      return 'Playing alone';
    case 'online':
      return undefined;
    case 'full':
      return 'The frontier is full, try again soon';
    case 'offline':
      return 'Offline, reconnecting';
    case 'elsewhere':
      return 'Playing in another tab';
    default:
      return 'Connecting';
  }
}
