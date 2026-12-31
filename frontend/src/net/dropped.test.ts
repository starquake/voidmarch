import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { PartId } from '../sim/parts.ts';

import { canSave, canTake, dropOwn, droppedBy, droppedNotice, forgetGoneSquadrons, gainOwn, lostNotice, pulse, reportAgain, savedNotice, towardWhite } from './dropped.ts';

const sanne = { owner: 'p1', name: 'Sanne', color: 0xfff08a, squadron: 'Alpha', tier: 2 };

test('a part a kill left has no owner; one a ship dropped has the owner and the tier it goes back to (#413)', () => {
  assert.equal(droppedBy({ ownerId: '', ownerName: '', ownerColor: 0, ownerSquadron: '', tier: 0 }), undefined);
  assert.deepEqual(droppedBy({ ownerId: 'p1', ownerName: 'Sanne', ownerColor: 0xfff08a, ownerSquadron: 'Alpha', tier: 2 }), sanne);
});

test('the owner and their squadmates can bring it back, nobody else (#413, decision 5)', () => {
  assert.equal(canSave(sanne, 'p1', '', undefined), true, 'the owner, even with no squadron');
  assert.equal(canSave(sanne, 'p2', 'Alpha', 'Alpha'), true, 'a squadmate');
  assert.equal(canSave(sanne, 'p2', 'Beta', 'Alpha'), false, 'another squadron');
  assert.equal(canSave(sanne, 'p2', '', 'Alpha'), false, 'no squadron');
  assert.equal(canSave(sanne, 'p2', 'Alpha', undefined), true, 'an owner who left counts in the squadron they had');
  assert.equal(canSave(sanne, 'p2', 'Alpha', 'Beta'), false, 'an owner who moved on counts in their new squadron');
  assert.equal(canSave(sanne, 'p2', 'Alpha', ''), true, 'an owner back in no squadron yet counts in the one they had');
  assert.equal(canSave(sanne, 'p2', 'Beta', ''), false, 'and only in that one');
  assert.equal(canSave({ ...sanne, squadron: '' }, 'p2', '', undefined), false, 'no squadron on either side is not a squadron');
});

test('a part brought back is no new part, so it gets no callout; a part never owned is (#413, #410)', () => {
  const unlocks = new Map<PartId, number>([['autoCannon', 2]]);
  dropOwn(unlocks, 'autoCannon', 2);
  assert.equal(unlocks.get('autoCannon'), 1, 'the owner keeps it a tier lower while it lies there');
  assert.equal(gainOwn(unlocks, 'autoCannon', 2), false, 'brought back: not new');
  assert.equal(unlocks.get('autoCannon'), 2);
  assert.equal(gainOwn(unlocks, 'rockets', 0), true, 'a part never owned is new');
  assert.equal(unlocks.get('rockets'), 0);
});

test("a part this player can take: a kill's part, or a dropped one they can bring back, so only those call for the hint to take it (#410, #413)", () => {
  const mine = (d: { owner: string }) => d.owner === 'p1';
  assert.equal(canTake({}, mine), true, "a kill's part");
  assert.equal(canTake({ dropped: sanne }, mine), true, 'their own dropped part');
  assert.equal(canTake({ dropped: { ...sanne, owner: 'p9' } }, mine), false, "a stranger's dropped part");
});

test('a kept squadron gone from the list is forgotten, as the server does: a new one may get its name (#413, decision 5)', () => {
  const left = { ...sanne };
  const backInNone = { ...sanne, owner: 'p2' };
  const stillListed = { ...sanne, owner: 'p3', squadron: 'Beta' };
  assert.equal(forgetGoneSquadrons([left, backInNone, stillListed], ['Beta']), true);
  assert.deepEqual(
    [left.squadron, backInNone.squadron, stillListed.squadron],
    ['', '', 'Beta'],
    'an owner who left, or came back in no squadron yet, loses the squadron that is gone',
  );
  assert.equal(canSave(left, 'p4', 'Alpha', undefined), false, "a new Alpha's player can't bring it back");
  assert.equal(canSave(backInNone, 'p4', 'Alpha', ''), false, "nor for an owner back in no squadron");
  assert.equal(forgetGoneSquadrons([left, backInNone, stillListed], ['Beta']), false, 'nothing more to forget');
});

test("after a regrade the dropped parts are reported again, and a kill's part is not (#413)", () => {
  const dropped = new Set([2, 3, 9]);
  assert.deepEqual(reportAgain([1, 2, 3, 4], (id) => dropped.has(id)), [2, 3]);
  assert.deepEqual(reportAgain([1, 4], (id) => dropped.has(id)), [], 'only kills: nothing again');
});

test('the owner reads what they dropped and how long they have (#413, decision 9)', () => {
  assert.equal(droppedNotice('zapper', 2, 60), 'You dropped your Mega Zapper. Get it back within 1 minute');
  assert.equal(droppedNotice('front', 1, 120), 'You dropped your Super Front Shield. Get it back within 2 minutes');
  assert.equal(droppedNotice('burst', 3, 45), 'You dropped your Hyper Burst Engine. Get it back within 45 seconds');
});

test('who brought it back, as each player reads it (#413, decision 10)', () => {
  const mira = { id: 'p2', name: 'Mira' };
  const owner = { id: 'p1', name: 'Sanne' };
  assert.equal(savedNotice('zapper', 2, 'p3', mira, owner), "Mira got Sanne's Mega Zapper back", 'a squadmate');
  assert.equal(savedNotice('zapper', 2, 'p1', mira, owner), 'Mira got your Mega Zapper back', 'the owner');
  assert.equal(savedNotice('zapper', 2, 'p2', mira, owner), "You got Sanne's Mega Zapper back", 'the saver');
  assert.equal(savedNotice('zapper', 2, 'p1', owner, owner), 'You got your Mega Zapper back', 'the owner, who saved it');
  assert.equal(savedNotice('zapper', 2, 'p3', owner, owner), 'Sanne got their Mega Zapper back', "a squadmate, when the owner saved it");
});

test('who saved it is told by player id, not by name: two players can share one (#413)', () => {
  const otherSanne = { id: 'p2', name: 'Sanne' };
  const owner = { id: 'p1', name: 'Sanne' };
  assert.equal(savedNotice('zapper', 2, 'p3', otherSanne, owner), "Sanne got Sanne's Mega Zapper back");
  assert.equal(savedNotice('zapper', 2, 'p3', owner, owner), 'Sanne got their Mega Zapper back');
});

test('when the time is up, the owner reads the tier they have now (#413, decision 10)', () => {
  assert.equal(lostNotice('zapper', 1), 'Your Zapper is now Super');
  assert.equal(lostNotice('autoCannon', 0), 'Your Auto Cannon is now plain');
});

test('the glow pulses once a period: still, then brightest halfway, then still again', () => {
  assert.equal(pulse(0, 1000), 0);
  assert.equal(pulse(500, 1000), 1);
  assert.ok(Math.abs(pulse(250, 1000) - 0.5) < 1e-9);
  assert.ok(Math.abs(pulse(1000, 1000)) < 1e-9);
  assert.ok(Math.abs(pulse(1250, 1000) - pulse(250, 1000)) < 1e-9);
});

test('a color goes toward white by a share', () => {
  assert.equal(towardWhite(0x204080, 0), 0x204080);
  assert.equal(towardWhite(0x204080, 1), 0xffffff);
  assert.equal(towardWhite(0x000000, 0.5), 0x808080);
  assert.equal(towardWhite(0xff0000, 0.5), 0xff8080);
});
