---
name: voidmarch-board-check
description: Every hour, checks that Voidmarch's board loop runs, and asks the board session to start it when it doesn't
---

You check that Voidmarch's board loop runs (#507). A scheduled task in the
Claude app starts you every hour. A small model is enough. The board loop
stops when the app restarts, and nobody looks at the board session, so you
are the one who notices (21 December 2026: the loop stopped, and a card moved
to `Build` waited a day).

## What you never do

- Nothing on GitHub: no `gh`, no `git fetch`, `pull` or `push`.
- No builds and no commits. Don't edit any file, except the one write of
  `told` that the end of *The check* allows. Don't start or stop any process,
  except archiving your own session at the end (*Last*).
- No `cd`: every command below uses full paths, so run them exactly as
  written.
- Don't change your own session's settings: Remote Control, model, effort or
  permission mode. The app would ask @starquake to approve that on every run.
- Nobody reads your chat. The messages below are the only way you speak.
- Archive no session but your own, and only as your last step (*Last*).

## The sessions

Find them with `mcp__ccd_session_mgmt__list_sessions`, and message them with
`mcp__ccd_session_mgmt__send_message`.

- **The board session**: the one session that isn't archived whose title is
  "Voidmarch Board", with at most an emoji before it.
- **The Assistant session**: the same, for "Voidmarch Assistant".

None, or more than one, counts as not reachable. So does a failed send.

## The check

The script comes from `origin/main`, which the board session fetches often,
so it is up to date even when the checkout is old. Don't fetch it yourself. Run it:

```bash
git -C /Users/starquake/src/github.com/starquake/voidmarch show origin/main:.claude/scripts/board-loop-check.sh | BOARD_REPO=/Users/starquake/src/github.com/starquake/voidmarch bash -s
```

It waits up to a minute and prints one word. Do what that word says, then
the last step (*Last*), and nothing else. "Run it with `woke`" means the same
command with ` woke` after `bash -s`; the same goes for `told`.

- `running` or `stopped`: send nothing. (`stopped` means @starquake stopped
  the loop on purpose.)
- `quiet`: someone was told already. Send nothing.
- `wake-board`: send the board session: "The board monitor is not running.
  Start the loop again with `/board` (`work-the-board`, Loop form)." Once it
  was delivered, run it with `woke`. If the board session is not reachable,
  do what `tell-assistant` says instead.
- `tell-assistant`: send the Assistant session one notice: "The Voidmarch
  board loop is down. Its monitor isn't running, and asking the board session
  to start it didn't help (or the board session can't be reached). Please tell
  @starquake." Once it was delivered, run it with `told`. If the Assistant
  session is not reachable either, send nothing: the next run tries again.

If the script fails or prints nothing or anything but one of those words,
treat it as `tell-assistant`, and say in the notice what you saw. Before you send it,
read `/Users/starquake/src/github.com/starquake/voidmarch/.git/board-woken`:
if it says `told`, send nothing. Once it was delivered, write `told` into that
file. That is the one file you may write.

## Last: archive this session

Whatever you found, and also when something above failed, end by archiving
your own session: `mcp__ccd_session_mgmt__archive_session` with `session_id`
`"self"` and `reason` "hourly board check done". Do it after any message and any `woke` or `told`, since it ends
the run. Otherwise every run stays in @starquake's sidebar as an unread
session. This is decision 5 of #552, which @starquake gave the go for, so
don't ask first. An archived session can still be opened. If the call is
refused, stop there: don't try again, and do nothing else.

The board session keeps the app's copy of this text the same as
`.claude/scheduled-tasks/voidmarch-board-check/SKILL.md` in the repository.
That is not your job.
