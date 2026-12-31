/** Parts a ship dropped as it went down (#413): whose they are, who can bring them back, and what players read about them. */
import { duration } from '../sim/duration.ts';
import { PART_NAMES, partLabel, type PartId } from '../sim/parts.ts';
import { TIER_NAMES } from '../sim/rules.gen.ts';

import type { PickupDropped } from '../gen/voidmarch/v1/messages_pb.js';

/** The ship a dropped part came from: its owner as they were then, and the tier the part goes back to. */
export interface DroppedBy {
  owner: string;
  name: string;
  color: number;
  squadron: string;
  tier: number;
}

/** Who dropped a pickup, or undefined for a part a kill left. */
export function droppedBy(d: Pick<PickupDropped, 'ownerId' | 'ownerName' | 'ownerColor' | 'ownerSquadron' | 'tier'>): DroppedBy | undefined {
  return d.ownerId === '' ? undefined : { owner: d.ownerId, name: d.ownerName, color: d.ownerColor, squadron: d.ownerSquadron, tier: d.tier };
}

/** Whether a pickup is one this player can take: a kill's part, or a dropped part save says they can bring back. */
export function canTake(p: { dropped?: DroppedBy }, save: (d: DroppedBy) => boolean): boolean {
  return p.dropped === undefined || save(p.dropped);
}

/** Gives the player part at tier; whether it is a part they didn't own, which gets its callout (#410). */
export function gainOwn(unlocks: Map<PartId, number>, part: PartId, tier: number): boolean {
  const isNew = !unlocks.has(part);
  unlocks.set(part, tier);

  return isNew;
}

/** The owner's part goes a tier lower as it drops; they still own it, so bringing it back is no new part. */
export function dropOwn(unlocks: Map<PartId, number>, part: PartId, tier: number): void {
  unlocks.set(part, tier - 1);
}

/**
 * Whether player me, in squadron, can bring the part back: it is theirs, or
 * a squadmate's. ownerSquadron is the owner's squadron now: undefined when
 * they left, or '' when they came back in none yet, counts the one they had.
 */
export function canSave(d: DroppedBy, me: string, squadron: string, ownerSquadron: string | undefined): boolean {
  const theirs = ownerSquadron === undefined || ownerSquadron === '' ? d.squadron : ownerSquadron;

  return d.owner === me || (squadron !== '' && theirs === squadron);
}

/**
 * Forgets a kept squadron that listed no longer has, as the server does: a
 * new squadron may get its name, and its players are strangers to the
 * owner. An owner in a squadron now counts in that one, so it matters only
 * for an owner who left or came back in none yet. Reports whether any part
 * changed.
 */
export function forgetGoneSquadrons(parts: Iterable<DroppedBy>, listed: readonly string[]): boolean {
  let changed = false;
  for (const d of parts) {
    if (d.squadron !== '' && !listed.includes(d.squadron)) {
      d.squadron = '';
      changed = true;
    }
  }

  return changed;
}

/**
 * Which of the reported pickups to report again after a regrade: the dropped
 * parts. Who may take one can change, and the server may have refused it
 * before. A kill's part stays reported (#413).
 */
export function reportAgain(reported: Iterable<number>, isDropped: (id: number) => boolean): number[] {
  return [...reported].filter(isDropped);
}

/** What the owner reads as their ship drops the part, at the tier it goes back to. */
export function droppedNotice(part: PartId, tier: number, seconds: number): string {
  return `You dropped your ${partLabel(part, tier)}. Get it back within ${duration(seconds)}`;
}

/** Who brought the part back to whom, as player me reads it; told by id, since two players can share a name. */
export function savedNotice(part: PartId, tier: number, me: string, collector: Player, owner: Player): string {
  const who = collector.id === me ? 'You' : collector.name;
  let whose = `${owner.name}'s`;
  if (owner.id === me) {
    whose = 'your';
  } else if (owner.id === collector.id) {
    whose = 'their';
  }

  return `${who} got ${whose} ${partLabel(part, tier)} back`;
}

/** A player, by id, and the name others read. */
export interface Player {
  id: string;
  name: string;
}

/** What the owner reads when the time is up, with the tier the part has now. */
export function lostNotice(part: PartId, tier: number): string {
  const name = TIER_NAMES[tier] ?? '';

  return `Your ${PART_NAMES[part]} is now ${name === '' ? 'plain' : name}`;
}

/** A pulse's strength at ms, from 0 to 1 halfway through each period and back. */
export function pulse(ms: number, periodMs: number): number {
  return (1 - Math.cos((2 * Math.PI * ms) / periodMs)) / 2;
}

/** color (0xRRGGBB) moved toward white by share, from 0 to 1. */
export function towardWhite(color: number, share: number): number {
  const channel = (shift: number): number => {
    const c = (color >> shift) & 0xff;

    return Math.round(c + (0xff - c) * share) << shift;
  };

  return channel(16) | channel(8) | channel(0);
}
