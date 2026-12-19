/**
 * Every notice the client said, for the E2E specs: a notice can replace
 * another within one frame, so sampling the one showing can miss it.
 */
export interface NoticeLog {
  /** How many notices were said in all. */
  said: number;
  /** The latest of them, oldest first. */
  recent: string[];
}

/** How many of the latest notices a log keeps. */
export const NOTICES_KEPT = 50;

/** Adds text to log. */
export function logNotice(log: NoticeLog, text: string): void {
  log.said++;
  log.recent.push(text);
  if (log.recent.length > NOTICES_KEPT) {
    log.recent.shift();
  }
}

/** The kept notices said after the first `from`, oldest first. */
export function noticesSince(log: NoticeLog, from: number): string[] {
  const count = log.said - from;

  return count > 0 ? log.recent.slice(-count) : [];
}
