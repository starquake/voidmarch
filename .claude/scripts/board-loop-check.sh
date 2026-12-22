#!/usr/bin/env bash
# board-loop-check.sh: says whether Voidmarch's board loop runs, and what the
# hourly check task should do about it (#507).
#
#   board-loop-check.sh         print one word, see below
#   board-loop-check.sh woke    record that the board session was told to start the loop
#   board-loop-check.sh told    record that the Assistant session was told
#   board-loop-check.sh stop    record that the loop was stopped on purpose ("stop the board")
#   board-loop-check.sh start   clear the stop record (the loop is starting)
#
# It works on the repository it lives in, or on BOARD_REPO when that is set,
# so it can also run from `git show origin/main:<this file> | BOARD_REPO=<checkout> bash -s`.
#
# The check prints one of:
#
#   running         Voidmarch's board monitor runs
#   stopped         the loop was stopped on purpose; leave it
#   wake-board      not running: tell the board session to start the loop, then run `woke`
#   tell-assistant  still not running an hour after `woke`: tell the Assistant session, then run `told`
#   quiet           not running, and someone was told already; send nothing
#
# The monitor is a process whose command line is `bash ...board-monitor.sh`
# and whose working folder belongs to this repository: the main checkout or
# any of its worktrees. Other projects run a monitor with the same file name, so the
# folder decides, through the git common dir (`.git` of the main checkout).
#
# The records live in that same `.git` folder. Every worktree shares it, git
# ignores files it doesn't know there, and unlike the scratchpad under
# /private/tmp, macOS never prunes it.
set -euo pipefail

# lsof lives in /usr/sbin on macOS, which a scheduled task's PATH may lack.
PATH="$PATH:/usr/sbin:/usr/bin:/bin"
for tool in git pgrep lsof; do
  command -v "$tool" > /dev/null || {
    echo "board-loop-check: $tool not found" >&2
    exit 1
  }
done

usage() {
  echo "usage: board-loop-check.sh [woke|told|stop|start]" >&2
  exit 2
}

# common_dir DIR: the absolute, symlink-free git common dir of DIR's checkout.
common_dir() {
  local dir
  dir=$(git -C "$1" rev-parse --path-format=absolute --git-common-dir 2> /dev/null) || return 1
  (cd "$dir" && pwd -P)
}

repo="${BOARD_REPO:-$(cd "$(dirname "$0")" && pwd -P)}"
if ! ours=$(common_dir "$repo"); then
  echo "board-loop-check: $repo is not inside a git checkout" >&2
  exit 1
fi
stopped="$ours/board-stopped"
woken="$ours/board-woken"

# monitor_runs: true when one of this repository's board monitors runs.
monitor_runs() {
  local pid cwd theirs
  # Only a shell running the script counts, not an editor or a tail on it.
  for pid in $(pgrep -f '(^|/)bash .*board-monitor\.sh$' || true); do
    cwd=$(lsof -a -p "$pid" -d cwd -Fn 2> /dev/null | sed -n 's/^n//p' | head -n 1) || continue
    [ -n "$cwd" ] || continue
    theirs=$(common_dir "$cwd") || continue
    [ "$theirs" = "$ours" ] && return 0
  done
  return 1
}

[ $# -le 1 ] || usage
case "${1:-}" in
  woke)
    echo woken > "$woken"
    exit 0
    ;;
  told)
    echo told > "$woken"
    exit 0
    ;;
  stop)
    date -u +%Y-%m-%dT%H:%M:%SZ > "$stopped"
    rm -f "$woken"
    exit 0
    ;;
  start)
    # The wake-up record stays until a check sees the monitor running, so a
    # start that fails still reaches the Assistant session an hour later.
    rm -f "$stopped"
    exit 0
    ;;
  "") ;;
  *) usage ;;
esac

if [ -e "$stopped" ]; then
  rm -f "$woken"
  echo stopped
  exit 0
fi

# Look twice: the board session may be arming the monitor this very moment.
if monitor_runs || { sleep "${BOARD_CHECK_PAUSE:-60}" && monitor_runs; }; then
  rm -f "$woken"
  echo running
  exit 0
fi

if [ ! -e "$woken" ]; then
  echo wake-board
elif [ "$(cat "$woken")" = told ]; then
  echo quiet
elif [ -z "$(find "$woken" -mmin +30)" ]; then
  # Woken less than half an hour ago: give the board session until the next run.
  echo quiet
else
  echo tell-assistant
fi
