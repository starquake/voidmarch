import { EVENT_COLOR, FIELD_COLOR, HELP_COLOR, MISSION_COLOR } from './tuning.ts';

/** How a run of text stands out: a key's name. */
export type Mark = 'key';

/** A run of text, marked or plain. */
export interface Span {
  text: string;
  mark?: Mark;
}

/** A line of text in runs. */
export type Line = readonly Span[];

/** One control: keycaps, or gold words for the mouse, a thumb or a touch button, and what it does. */
export interface ControlRow {
  keys: readonly string[];
  style: 'keys' | 'words';
  text: string;
}

/** Controls under a header, sorted by what you want to do (#606, decision 29). */
export interface ControlGroup {
  title: string;
  rows: readonly ControlRow[];
}

/**
 * A fact's picture, as the game draws it: an edge arrow or the force field in
 * its color, or a sprite the game loads at boot: a hull, or a pickup's first
 * frame. A downed hull is gray, as on a downed player's card.
 */
export type Picture =
  | { kind: 'arrow'; color: string }
  | { kind: 'field'; color: string }
  | { kind: 'hull'; file: string; down: boolean }
  | { kind: 'pickup'; file: string };

/** One fact of how the game works, with its picture (#606, decision 29). */
export interface Fact {
  title: string;
  text: string;
  picture: Picture;
}

/** What the long intro screen says (#193), from F1 or Help, for keyboard and mouse or for touch. */
export interface IntroContent {
  premise: Line;
  /** How to open and close the screen, beside the title. */
  hint: Line;
  controls: readonly ControlGroup[];
  /** How the game works: the same facts as the hints (#606, decision 17). */
  howItWorks: readonly Fact[];
  friends: string;
}

/** What the short intro screen of the first visit says (#606, decision 1): the goal, how to move, aim and fire, and where the rest is. */
export interface ShortIntro {
  premise: Line;
  basics: readonly ControlRow[];
  more: Line;
}

const plain = (text: string): Span => ({ text });
const key = (text: string): Span => ({ text, mark: 'key' });
const keys = (names: readonly string[], text: string): ControlRow => ({ keys: names, style: 'keys', text });
const words = (name: string, text: string): ControlRow => ({ keys: [name], style: 'words', text });

const GOAL = 'Destroy the enemies around your home planet, together with your friends.';

const WHEN_DOWN = 'When your ship is down';

const KEYBOARD: readonly ControlGroup[] = [
  {
    title: 'Fly and fight',
    rows: [
      keys(['W', 'A', 'S', 'D'], 'Move'),
      words('Mouse', 'Aim'),
      words('Hold left button', 'Fire. The Big Space Gun charges for a moment before each shot. Hold to keep firing.'),
      keys(['1', '2', '3'], 'Tap to change weapon, engine or shield'),
      words('Click a slot', 'Bottom left: choose another part you have'),
    ],
  },
  {
    title: WHEN_DOWN,
    rows: [keys(['H'], 'Respawn at home'), keys(['J'], 'Respawn next to a friend'), keys(['C'], 'Change squadron')],
  },
  {
    title: 'Map and scores',
    rows: [
      keys(['M'], 'Map. Click a sector to send your squadron there.'),
      keys(['Tab'], 'Hold to see the scores'),
      keys(['O'], 'The victory screen, once the season is won'),
    ],
  },
  {
    title: 'Screens and mouse',
    rows: [
      keys(['F1'], 'This screen'),
      keys(['F2'], 'Settings. There, W can also fly toward the mouse.'),
      words('Click the game', 'Keep the mouse in the window. Esc lets it go.'),
    ],
  },
];

const TOUCH: readonly ControlGroup[] = [
  {
    title: 'Fly and fight',
    rows: [
      words('Left half', 'A stick shows where your thumb lands. Push it to move.'),
      words('Right half', 'Push the stick to aim and fire. The Big Space Gun charges for a moment before each shot. Hold to keep firing.'),
      words('A slot', 'Bottom left: tap it, then choose a part you have'),
    ],
  },
  {
    title: WHEN_DOWN,
    rows: [words('Respawn', 'At home, or next to a friend'), words('Squadron', 'Change squadron')],
  },
  {
    title: 'Map and screens',
    rows: [
      words('Small map', 'Opens the map. Tap a sector to send your squadron there.'),
      words('Settings', 'Sound, controls, effects'),
      words('Help', 'This screen'),
    ],
  },
];

const hex = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;

// The same facts as the hints in hints.ts (#606, decision 17): a change to one is made to the other.
const HOW_IT_WORKS: readonly Fact[] = [
  {
    title: 'Mission',
    text: 'Destroy all enemies in the sector. Reward: a new part for everyone. Most destroyed enemies stay gone, so you can come back later.',
    picture: { kind: 'arrow', color: hex(MISSION_COLOR) },
  },
  { title: 'Red arrow', text: 'Enemies attack a sector. Stop them, or we lose it.', picture: { kind: 'arrow', color: hex(EVENT_COLOR) } },
  {
    title: 'Blue arrow',
    text: 'A ship needs help. Destroy the guards and stay next to the ship. Reward: a new part, and 1 respawn next to a friend.',
    picture: { kind: 'arrow', color: hex(HELP_COLOR) },
  },
  {
    title: 'Force field',
    text: 'Clear 4 sectors of this ring. Then destroy the Dreadnought to open it.',
    picture: { kind: 'field', color: hex(FIELD_COLOR) },
  },
  { title: 'Parts', text: "Fly over a part to take it. Your whole squadron gets it. Each part has its own strengths: read them in its slot's list.", picture: { kind: 'pickup', file: 'weapon-rockets' } },
  { title: 'Shield', text: 'Your first shield only protects the front of your ship. Aim at the enemy.', picture: { kind: 'pickup', file: 'shield-front' } },
  { title: 'Friend down', text: 'Stay next to your friend to bring them back.', picture: { kind: 'hull', file: 'hull-very-damaged', down: true } },
  { title: 'Squadron', text: 'A team of up to 4 players with the same mission.', picture: { kind: 'hull', file: 'hull-full-health', down: false } },
];

/** The path under assets/ of a picture's sprite, or undefined for one drawn as a shape. */
export function pictureAsset(picture: Picture): string | undefined {
  switch (picture.kind) {
    case 'hull':
      return `mainship/${picture.file}.png`;
    case 'pickup':
      return `pickups/${picture.file}.png`;
    case 'arrow':
    case 'field':
      return undefined;
  }
}

const BASIC_KEYS: readonly ControlRow[] = [keys(['W', 'A', 'S', 'D'], 'Move'), words('Mouse', 'Aim'), words('Hold left button', 'Fire')];

const BASIC_THUMBS: readonly ControlRow[] = [words('Left thumb', 'Move'), words('Right thumb', 'Aim and fire')];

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
    controls: touch ? TOUCH : KEYBOARD,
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
