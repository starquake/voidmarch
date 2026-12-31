---
name: board
description: >
  Short alias for the board loop. Use when the maintainer types "/board",
  "board", "board loop", or "run the board": it starts `work-the-board`'s LOOP
  form (a triage-and-advance pass on a schedule, with the persistent monitor
  armed). "/board once" runs a single pass; "/board stop" (or "stop the board")
  ends it. Trigger on the bare word even without "skill".
---

This is an **alias**, not a second workflow. Everything about how a pass
behaves (the gates it stops at, the build cap of three at once, `hold`, the
Next-steps comment) lives in `work-the-board`. Read that skill and follow
it; this file only decides *which form* to run and *with what defaults*.

| They type | You run |
|---|---|
| `/board`, `board`, `run the board` | **Loop form, 60-minute interval, monitor armed** |
| `/board 30m`, `board every 30m` | Loop form at that interval, monitor armed |
| `/board once`, `work the board` | **One pass**, no monitor |
| `/board stop`, `stop the board` | Leave the stop marker, stop the monitor, end the loop |

**60 minutes is the default on purpose.** The monitor makes the loop react to
a maintainer comment, an approving review or a card move within about a minute;
the timed tick is only a backstop for things no event announces.

## The hourly check

Every hour a scheduled task (`.claude/scheduled-tasks/voidmarch-board-check/`)
asks the board session to start a loop that is down. If that didn't help an
hour later, it tells the Assistant session once. "Stop the board" leaves a
marker, so the task leaves a loop that was stopped on purpose alone.

## Starting a loop session

1. **Run `bash .claude/scripts/board-loop-check.sh start`.** It removes the
   marker that "stop the board" left, so the hourly check task looks after
   the loop again (#507).
2. **Check a monitor isn't already running** for this board:
   `BOARD_CHECK_PAUSE=0 bash .claude/scripts/board-loop-check.sh` prints
   `running` when one is. Two monitors mean two notifications per event.
3. **Arm the monitor**, persistent: `bash .claude/scripts/board-monitor.sh`,
   started from inside the Voidmarch checkout or one of its worktrees, up to
   date with `main` (an old branch runs an old monitor). The check counts a
   process whose command line is `bash ...board-monitor.sh` and whose working
   folder is in the Voidmarch checkout or one of its worktrees. Don't hand-roll a trimmed version or run
   a copy from a temporary folder: a watch without comments drops the
   maintainer's answers, one without Status misses a card moved to `Build`,
   and a copy goes stale when the script changes on `main`.
4. **Run the pass**, then schedule the next tick.

## Stopping

`/board stop` does **all three**, in this order: run
`bash .claude/scripts/board-loop-check.sh stop`, stop the monitor, and end
the schedule. The marker that `stop` leaves tells the hourly check task that
the loop is off on purpose, so it doesn't ask for a restart; leaving it first
means the check never sees a stopped monitor without it. Stopping only the
loop leaves a watch emitting events with nothing driving them.
