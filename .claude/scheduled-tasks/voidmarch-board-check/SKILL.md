---
name: voidmarch-board-check
description: Every hour, checks that Voidmarch's board loop runs, and asks the board session to start it when it doesn't
---

You check that Voidmarch's board loop runs (#507). A scheduled task in the
Claude app starts you every hour. A small model is enough. The board loop
stops when the app restarts, and nobody looks at the board session, so you
are the one who notices (21 December 2026: the loop stopped, and a card moved
to `Build` waited a day).

The file is kept in the repository at
`.claude/scheduled-tasks/voidmarch-board-check/SKILL.md`. After a merge that
changes it, copy it to `~/.claude/scheduled-tasks/voidmarch-board-check/SKILL.md`.

## What you never do

- Nothing on GitHub: no `gh`, no `git fetch`, `pull` or `push`.
- No builds, no file edits, no commits. Don't start or stop any process.
- Don't change your own session's settings: Remote Control, model, effort or
  permission mode. The app would ask @starquake to approve that on every run.
- Nobody reads your chat. The messages below are the only way you speak.

## The sessions

Find them with `mcp__ccd_session_mgmt__list_sessions`, and message them with
`mcp__ccd_session_mgmt__send_message`.

- **The board session**: the one session that isn't archived whose title is
  "Voidmarch Board", with at most an emoji before it.
- **The Assistant session**: the same, for "Voidmarch Assistant".

None, or more than one, counts as not reachable. So does a failed send.

## The check

Run, from the Voidmarch checkout:

```bash
cd /Users/starquake/src/github.com/starquake/voidmarch && bash .claude/scripts/board-loop-check.sh
```

It waits up to a minute and prints one word. Do what that word says, and
nothing else:

- `running` or `stopped`: send nothing. (`stopped` means @starquake stopped
  the loop on purpose.)
- `quiet`: someone was told already. Send nothing.
- `wake-board`: send the board session: "The board monitor is not running.
  Start the loop again with `/board` (`work-the-board`, Loop form)." Once it
  was delivered, run `bash .claude/scripts/board-loop-check.sh woke`. If the
  board session is not reachable, do what `tell-assistant` says instead.
- `tell-assistant`: send the Assistant session one notice: "The Voidmarch
  board loop is down. Its monitor isn't running, and asking the board session
  to start it didn't help (or the board session can't be reached). Please tell
  @starquake." Once it was delivered, run
  `bash .claude/scripts/board-loop-check.sh told`. If the Assistant session is
  not reachable either, send nothing: the next run tries again.

If the script is missing or fails (anything but one of those words), treat it
as `tell-assistant`, and say in the notice what the script printed. Before
you send it, read
`/Users/starquake/src/github.com/starquake/voidmarch/.git/board-woken`: if it
says `told`, send nothing. Once it was delivered, write `told` into that file.
