import assert from 'node:assert/strict';
import { test } from 'node:test';

import { NOTICES_KEPT, type NoticeLog, logNotice, noticesSince } from './noticelog.ts';

const empty = (): NoticeLog => ({ said: 0, recent: [] });

test('logNotice counts every notice and keeps them in order', () => {
  const log = empty();
  logNotice(log, 'a');
  logNotice(log, 'b');
  assert.deepEqual(log, { said: 2, recent: ['a', 'b'] });
});

test('logNotice keeps only the latest notices', () => {
  const log = empty();
  for (let i = 0; i < NOTICES_KEPT + 3; i++) {
    logNotice(log, String(i));
  }
  assert.equal(log.said, NOTICES_KEPT + 3);
  assert.equal(log.recent.length, NOTICES_KEPT);
  assert.equal(log.recent[0], '3');
  assert.equal(log.recent.at(-1), String(NOTICES_KEPT + 2));
});

test('noticesSince gives the notices said after a count, even ones said in the same frame', () => {
  const log = empty();
  logNotice(log, 'before');
  const from = log.said;
  logNotice(log, 'rescued a ship');
  logNotice(log, 'Derelict released');
  assert.deepEqual(noticesSince(log, from), ['rescued a ship', 'Derelict released']);
  assert.deepEqual(noticesSince(log, log.said), []);
});

test('noticesSince gives what is kept when more were said than are kept', () => {
  const log = empty();
  for (let i = 0; i < NOTICES_KEPT + 5; i++) {
    logNotice(log, String(i));
  }
  assert.equal(noticesSince(log, 0).length, NOTICES_KEPT);
});

test('noticesSince gives nothing for a count from a log that started again', () => {
  const log = empty();
  logNotice(log, 'a');
  assert.deepEqual(noticesSince(log, 5), []);
});
