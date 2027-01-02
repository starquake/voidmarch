import { CONTROL_MODES, type ControlMode } from './input.ts';
import { FPS_CAP, ROTATION_SNAP_STEPS, VOLUME_STEP } from './tuning.ts';

/** A setting Auto can choose (#601): the player's pick, or undefined for Auto, and what Auto makes it now. */
export interface AutoOption<T> {
  picked: T | undefined;
  auto: T;
}

/** The resolutions a player can pick (#143); Auto's lower one shows as low. */
export type ResolutionPick = 'full' | 'low';

/** The settings screen's options (#145), as the player has them. */
export interface Options {
  /** Volumes in percent, 0 for off (#437). */
  sound: number;
  music: number;
  controls: ControlMode;
  snapRotation: boolean;
  effects: AutoOption<boolean>;
  fpsCap: boolean;
  resolution: AutoOption<ResolutionPick>;
  /** A whole-number zoom at full resolution, so every art pixel is the same size there (#475). */
  pixelPerfect: boolean;
  mouseLock: boolean;
  /** The one-time hints (#410). */
  hints: boolean;
  /** The boss captains' lines (#417). */
  taunts: boolean;
}

export type OptionId = keyof Options;

/** The options in the screen's order. */
export const OPTION_IDS: readonly OptionId[] = ['sound', 'music', 'controls', 'snapRotation', 'effects', 'fpsCap', 'resolution', 'pixelPerfect', 'mouseLock', 'hints', 'taunts'];

/** One row of the settings screen: the option, its name and its value, as text, and a volume's percent for its slider (#438). */
export interface OptionRow {
  id: OptionId;
  label: string;
  value: string;
  volume?: number;
}

const onOff = (on: boolean): string => (on ? 'on' : 'off');

/** An option Auto can choose, as text: the pick, or what Auto does now (#601, decision 14). */
const autoText = <T>(option: AutoOption<T>, text: (value: T) => string): string => (option.picked === undefined ? `auto (${text(option.auto)})` : text(option.picked));

/** The pick after option's in direction: Auto, then each of values in turn, then Auto again (#601); -1 goes the other way. */
function nextPick<T>(option: AutoOption<T>, values: readonly T[], direction: -1 | 1 = 1): AutoOption<T> {
  const picks = [undefined, ...values];
  const at = option.picked === undefined ? 0 : values.indexOf(option.picked) + 1;

  return { ...option, picked: picks[(at + direction + picks.length) % picks.length] };
}

const FULL_VOLUME = 100;

type VolumeId = 'sound' | 'music';

const isVolume = (id: OptionId): id is VolumeId => id === 'sound' || id === 'music';

const volumeText = (volume: number): string => (volume <= 0 ? 'off' : `${String(volume)}%`);

const clampVolume = (volume: number): number => Math.min(FULL_VOLUME, Math.max(0, volume));

/** The volume step nearest to volume, within 0 to 100. */
export function snapVolume(volume: number): number {
  return clampVolume(Math.round(volume / VOLUME_STEP) * VOLUME_STEP);
}

/** The step above or below volume, stopping at 100 and 0; a volume between steps moves to the next one that way. */
function stepVolume(volume: number, direction: -1 | 1): number {
  const steps = clampVolume(volume) / VOLUME_STEP;

  return clampVolume((direction > 0 ? Math.floor(steps) + 1 : Math.ceil(steps) - 1) * VOLUME_STEP);
}

/** The screen's rows for options. */
export function optionRows(options: Options): OptionRow[] {
  const values: Record<OptionId, [string, string]> = {
    sound: ['Sound', volumeText(options.sound)],
    music: ['Music', volumeText(options.music)],
    controls: ['Controls', options.controls === 'ship' ? 'ship-relative' : 'screen-relative'],
    snapRotation: ['Rotation', options.snapRotation ? `${String(ROTATION_SNAP_STEPS)} directions` : 'free'],
    effects: ['Effects', autoText(options.effects, onOff)],
    fpsCap: ['Frame rate', options.fpsCap ? `capped at ${String(FPS_CAP)}` : 'the display\'s own'],
    resolution: ['Resolution', autoText(options.resolution, (r) => r)],
    pixelPerfect: ['Pixel-perfect', onOff(options.pixelPerfect)],
    mouseLock: ['Mouse', options.mouseLock ? 'kept in the window' : 'free'],
    hints: ['Hints', onOff(options.hints)],
    taunts: ['Boss taunts', onOff(options.taunts)],
  };

  return OPTION_IDS.map((id) => {
    const row = { id, label: values[id][0], value: values[id][1] };

    return isVolume(id) ? { ...row, volume: options[id] } : row;
  });
}

/** Options with id changed to its next value: a volume steps down, and from off back to 100%; Effects and Resolution go round Auto and their two values. */
export function changeOption(options: Options, id: OptionId): Options {
  if (isVolume(id)) {
    return { ...options, [id]: options[id] <= 0 ? FULL_VOLUME : stepVolume(options[id], -1) };
  }
  if (id === 'controls') {
    const next = CONTROL_MODES[(CONTROL_MODES.indexOf(options.controls) + 1) % CONTROL_MODES.length] ?? options.controls;

    return { ...options, controls: next };
  }
  if (id === 'effects') {
    return { ...options, effects: nextPick(options.effects, [true, false]) };
  }
  if (id === 'resolution') {
    return { ...options, resolution: nextPick(options.resolution, ['full', 'low'] as const) };
  }

  return { ...options, [id]: !options[id] };
}

/**
 * Options with id moved by an arrow key: a volume steps up or down and stops
 * at 100% and off, Effects and Resolution go through their picks either way,
 * and the rest change as a click does.
 */
export function stepOption(options: Options, id: OptionId, direction: -1 | 1): Options {
  if (isVolume(id)) {
    return { ...options, [id]: stepVolume(options[id], direction) };
  }
  if (id === 'effects') {
    return { ...options, effects: nextPick(options.effects, [true, false], direction) };
  }
  if (id === 'resolution') {
    return { ...options, resolution: nextPick(options.resolution, ['full', 'low'] as const, direction) };
  }

  return changeOption(options, id);
}

/** Options with the volume id set to the step nearest volume, as the slider sets it (#438); any other option stays. */
export function slideOption(options: Options, id: OptionId, volume: number): Options {
  return isVolume(id) ? { ...options, [id]: snapVolume(volume) } : options;
}

/** The selected row after moving by step, wrapping round the rows. */
export function moveSelection(selected: number, step: number, rows: number): number {
  return rows === 0 ? 0 : (((selected + step) % rows) + rows) % rows;
}
