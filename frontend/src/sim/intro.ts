/** How a run of text stands out: a blue word, or a key's name. */
export type Mark = 'blue' | 'key';

/** A run of text, marked or plain. */
export interface Span {
  text: string;
  mark?: Mark;
}

/** A line of text in runs. */
export type Line = readonly Span[];

/** One control: the keys, buttons or gestures, and what they do. */
export interface ControlRow {
  keys: readonly string[];
  text: string;
}

/** A column of controls: keycaps for a keyboard, gold names for touch buttons, plain names for the rest. */
export interface ControlColumn {
  title: string;
  style: 'keys' | 'buttons' | 'plain';
  rows: readonly ControlRow[];
  note?: string;
}

/** What the long intro screen says (#193), from F1 or Help, for keyboard and mouse or for touch. */
export interface IntroContent {
  premise: Line;
  /** How to open and close the screen, beside the title. */
  hint: Line;
  controls: readonly [ControlColumn, ControlColumn];
  /** How the game works: the same facts as the hints (#606, decision 17). */
  howItWorks: readonly Line[];
  friends: string;
}

/** One of the short screen's controls: keycaps, or gold words, and what they do. */
export interface BasicRow {
  keys: readonly string[];
  style: 'keys' | 'words';
  text: string;
}

/** What the short intro screen of the first visit says (#606, decision 1): the goal, how to move, aim and fire, and where the rest is. */
export interface ShortIntro {
  premise: Line;
  basics: readonly BasicRow[];
  more: Line;
}

const plain = (text: string): Span => ({ text });
const blue = (text: string): Span => ({ text, mark: 'blue' });
const key = (text: string): Span => ({ text, mark: 'key' });

const GOAL = 'Destroy the enemies around your home planet, together with your friends.';

const KEYBOARD: ControlColumn = {
  title: 'Keyboard',
  style: 'keys',
  rows: [
    { keys: ['W', 'A', 'S', 'D'], text: 'Move' },
    { keys: ['1', '2', '3'], text: 'Tap to change weapon, engine or shield. The list shows for 2 seconds.' },
    { keys: ['M'], text: 'Map' },
    { keys: ['Tab'], text: 'Hold to see the scores' },
    { keys: ['H', 'J'], text: 'When your ship is down: respawn at home, or next to a friend' },
    { keys: ['C'], text: 'When your ship is down: change squadron' },
    { keys: ['O'], text: 'The victory screen, once the season is won' },
    { keys: ['F2'], text: 'Settings' },
    { keys: ['F1'], text: 'This screen' },
  ],
};

const MOUSE: ControlColumn = {
  title: 'Mouse',
  style: 'plain',
  rows: [
    { keys: ['Point'], text: 'Aim' },
    { keys: ['Hold left'], text: 'Fire. The Big Space Gun charges, and shoots when you let go.' },
    { keys: ['Click'], text: 'On the map: send your squadron to a sector' },
    { keys: ['Click a slot'], text: 'Bottom left: choose another part you have' },
    { keys: ['Click the game'], text: 'Keep the mouse in the window. Esc lets it go.' },
  ],
  note: 'W flies up the screen. In the settings, W can fly toward the mouse instead.',
};

const THUMBS: ControlColumn = {
  title: 'Thumbs',
  style: 'plain',
  rows: [
    { keys: ['Left half'], text: 'A stick shows where your thumb lands. Push it to move.' },
    { keys: ['Right half'], text: 'Push the stick to aim and fire. The Big Space Gun shoots when you let go.' },
    { keys: ['Small map'], text: 'Opens the map. Tap a sector to send your squadron there.' },
    { keys: ['A slot'], text: 'Bottom left: tap it, then choose a part you have' },
  ],
};

const BUTTONS: ControlColumn = {
  title: 'Buttons',
  style: 'buttons',
  rows: [
    { keys: ['Respawn'], text: 'When your ship is down: at home, or next to a friend' },
    { keys: ['Squadron'], text: 'When your ship is down: change squadron' },
    { keys: ['Settings'], text: 'Sound, controls, effects' },
    { keys: ['Help'], text: 'This screen' },
  ],
};

// The same facts as the hints in hints.ts (#606, decision 17): a change to one is made to the other.
const HOW_IT_WORKS: readonly Line[] = [
  [blue('Mission:'), plain(' Destroy all enemies in the sector. Reward: a new part for everyone. Destroyed enemies stay gone, so you can come back later.')],
  [blue('Red arrow:'), plain(' Enemies attack a sector. Stop them, or we lose it.')],
  [blue('Blue arrow:'), plain(' A ship needs help. Destroy the guards and stay next to the ship. Reward: a new part, and 1 respawn next to a friend.')],
  [blue('Force field:'), plain(' Destroy the Dreadnought of this ring to open it.')],
  [blue('Parts:'), plain(' Fly over a part to take it. Your whole squadron gets it.')],
  [blue('Shield:'), plain(' It only protects the front of your ship. Aim at the enemy.')],
  [blue('Friend down:'), plain(' Stay next to your friend to bring them back.')],
  [blue('Squadron:'), plain(' A team of up to 4 players with the same mission.')],
];

const BASIC_KEYS: readonly BasicRow[] = [
  { keys: ['W', 'A', 'S', 'D'], style: 'keys', text: 'Move' },
  { keys: ['Mouse'], style: 'words', text: 'Aim' },
  { keys: ['Hold left button'], style: 'words', text: 'Fire' },
];

const BASIC_THUMBS: readonly BasicRow[] = [
  { keys: ['Left thumb'], style: 'words', text: 'Move' },
  { keys: ['Right thumb'], style: 'words', text: 'Aim and fire' },
];

/** The first visit's short screen (#606, decision 1), with the controls of the device. */
export function shortIntro(touch: boolean): ShortIntro {
  return {
    premise: [plain(GOAL)],
    basics: touch ? BASIC_THUMBS : BASIC_KEYS,
    more: touch ? [key('Help'), plain(', top left, explains more.')] : [key('F1'), plain(' shows all the keys.')],
  };
}

/** How to open and close the screen; while the game loads behind it (#227), it closes only once that is done. */
function hint(touch: boolean, loading: boolean): Line {
  if (touch) {
    return [key('Help'), plain(loading ? ', top left, opens this again' : ', top left, opens this again · Tap beside it to close')];
  }

  return loading
    ? [key('F1'), plain(' opens and closes this')]
    : [key('F1'), plain(' opens and closes this · '), key('Esc'), plain(' closes it · The game goes on behind it')];
}

/** The long intro screen's content, with the controls of the device: keyboard and mouse, or touch (decision 6). */
export function introContent(touch: boolean, loading = false): IntroContent {
  return {
    premise: [plain(`${GOAL} In each ring, destroy the Dreadnought to open the next ring.`)],
    hint: hint(touch, loading),
    controls: touch ? [THUMBS, BUTTONS] : [KEYBOARD, MOUSE],
    howItWorks: HOW_IT_WORKS,
    friends: 'Everyone with this link plays in the same world, up to 16 ships.',
  };
}

/** A line's text without its marks. */
export function lineText(line: Line): string {
  return line.map((s) => s.text).join('');
}

/** The link to share: the page's address without its query, so `?touch=1` and `?wire=json` stay with this browser. */
export function shareLink(location: Pick<Location, 'origin' | 'pathname'>): string {
  return location.origin + location.pathname;
}
