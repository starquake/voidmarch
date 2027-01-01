#!/usr/bin/env bash
# board-loop-check_test.sh: runs board-loop-check.sh in throwaway git
# repositories, with stub pgrep and lsof that answer from files, and checks
# the word it prints and the records it leaves.
set -uo pipefail

# git rebase -x sets GIT_DIR in a worktree; git here must see only this test's repositories (#631).
# shellcheck disable=SC2046 # one variable name per word
unset $(git rev-parse --local-env-vars)

source_script="$(cd "$(dirname "$0")" && pwd)/board-loop-check.sh"
failed=0
root="$(mktemp -d)" || exit 1
trap 'rm -rf "$root"' EXIT

fail() {
  echo "FAIL: $*" >&2
  failed=1
}

# git_init DIR: a repository at DIR with one empty commit.
git_init() {
  git init -q "$1"
  git -C "$1" -c user.name=test -c user.email=test@example.com -c commit.gpgsign=false \
    commit -q --allow-empty -m init
}

# setup: Voidmarch with a worktree, a look-alike clone beside it, another
# project, and stubs. The procs file lists the running processes, one
# "PID COMMAND LINE" per line, and the pgrep stub matches its pattern against
# them as pgrep -f does; cwd.PID holds where lsof says that process runs.
setup() {
  t="$(cd "$(mktemp -d "$root/XXXXXX")" && pwd -P)"
  vm="$t/voidmarch"
  git_init "$vm"
  git -C "$vm" worktree add -q --detach "$vm/.claude/worktrees/board"
  wt="$vm/.claude/worktrees/board"
  mkdir -p "$vm/.claude/scripts" "$wt/.claude/scripts"
  cp "$source_script" "$vm/.claude/scripts/"
  cp "$source_script" "$wt/.claude/scripts/"
  git_init "$t/voidmarch-harden-deploy"
  git_init "$t/seatsome"
  mkdir -p "$t/plain"

  stub="$t/stub"
  mkdir -p "$stub"
  : > "$stub/procs"
  cat > "$stub/pgrep" << 'STUB'
#!/bin/sh
echo "pgrep $*" >> "$STUB/calls"
n=$(cat "$STUB/count" 2>/dev/null || echo 0)
echo $((n + 1)) > "$STUB/count"
# procs.N, when present, answers the Nth call instead of procs.
f="$STUB/procs"
[ -f "$STUB/procs.$((n + 1))" ] && f="$STUB/procs.$((n + 1))"
[ "$1" = -f ] || exit 3
found=1
while read -r pid cmd; do
  if printf '%s\n' "$cmd" | grep -Eq -- "$2"; then
    echo "$pid"
    found=0
  fi
done < "$f"
exit $found
STUB
  cat > "$stub/lsof" << 'STUB'
#!/bin/sh
pid=""
while [ $# -gt 0 ]; do
  [ "$1" = -p ] && pid="$2"
  shift
done
[ -f "$STUB/cwd.$pid" ] || exit 1
printf 'p%s\nfcwd\nn%s\n' "$pid" "$(cat "$STUB/cwd.$pid")"
STUB
  chmod +x "$stub/pgrep" "$stub/lsof"
}

teardown() {
  rm -rf "$t"
}

# monitor PID DIR [COMMAND]: a process with this pid runs COMMAND in DIR; by
# default the monitor as the skills start it.
monitor() {
  echo "$1 ${3:-bash .claude/scripts/board-monitor.sh}" >> "$stub/procs"
  echo "$2" > "$stub/cwd.$1"
}

# check [ARG] [DIR]: run the copy of the script in DIR (the main checkout by
# default), and keep its output and exit code in $out and $code.
check() {
  local dir="${2:-$vm}"
  out=$(STUB="$stub" PATH="$stub:$PATH" BOARD_CHECK_PAUSE=0 \
    bash "$dir/.claude/scripts/board-loop-check.sh" ${1:+"$1"} 2>&1)
  code=$?
}

# expect NAME WANT: the last check printed WANT and exited 0.
expect() {
  if [ "$code" -ne 0 ] || [ "$out" != "$2" ]; then
    fail "$1: got '$out' (exit $code), want '$2'"
  fi
}

# age_woken: make the wake-up record years old.
age_woken() {
  touch -t 202001010000 "$vm/.git/board-woken"
}

test_no_monitor() {
  setup
  check
  expect "no monitor" wake-board
  if [ "$(wc -l < "$stub/calls" | tr -d ' ')" != 2 ]; then
    fail "no monitor: pgrep ran $(wc -l < "$stub/calls" | tr -d ' ') times, want 2 (it looks twice)"
  fi
  teardown
}

test_monitor_in_worktree() {
  setup
  monitor 101 "$wt"
  check
  expect "monitor in a worktree" running
  teardown
}

test_monitor_in_main_checkout_subfolder() {
  setup
  monitor 101 "$vm/.claude"
  check
  expect "monitor in the main checkout" running
  teardown
}

test_check_from_worktree() {
  setup
  monitor 101 "$vm"
  check "" "$wt"
  expect "check run from a worktree" running
  teardown
}

test_how_it_runs() {
  setup
  monitor 101 "$wt" "/bin/bash /private/tmp/scratchpad/vm-board-monitor.sh"
  check
  expect "a copy run by bash" running
  : > "$stub/procs"
  monitor 102 "$wt" "tail -f .claude/scripts/board-monitor.sh"
  monitor 103 "$wt" "vim .claude/scripts/board-monitor.sh"
  monitor 104 "$wt" "/bin/bash -c bash .claude/scripts/board-monitor.sh < /dev/null && pwd -P >| /tmp/cwd"
  monitor 105 "$wt" "bash .claude/scripts/board-monitor.sh.orig"
  check
  expect "an editor, a tail, a wrapper shell or another file" wake-board
  teardown
}

test_other_projects_monitor() {
  setup
  monitor 201 "$t/seatsome"
  check
  expect "another project's monitor" wake-board
  teardown
}

test_look_alike_clone() {
  setup
  monitor 201 "$t/voidmarch-harden-deploy"
  check
  expect "a clone whose name starts like ours" wake-board
  teardown
}

test_not_a_checkout_or_gone() {
  setup
  monitor 201 "$t/plain"
  monitor 202 "$t/gone"
  echo "203 bash .claude/scripts/board-monitor.sh" >> "$stub/procs"
  check
  expect "monitors outside any checkout, or with no folder" wake-board
  teardown
}

test_ours_among_others() {
  setup
  monitor 201 "$t/seatsome"
  monitor 101 "$wt"
  check
  expect "ours after another project's" running
  teardown
}

test_second_look() {
  setup
  : > "$stub/procs.1"
  echo "101 bash .claude/scripts/board-monitor.sh" > "$stub/procs.2"
  echo "$wt" > "$stub/cwd.101"
  check
  expect "a monitor armed between the two looks" running
  teardown
}

test_stopped() {
  setup
  check stop "$wt"
  expect "stop" ""
  [ -f "$vm/.git/board-stopped" ] || fail "stop from a worktree: no marker in the main checkout's .git"
  check
  expect "stopped, no monitor" stopped
  monitor 101 "$wt"
  check
  expect "stopped, a monitor running" stopped
  check start "$wt"
  [ ! -e "$vm/.git/board-stopped" ] || fail "start: the stop marker is still there"
  check
  expect "started again" running
  teardown
}

test_wake_then_tell_then_quiet() {
  setup
  check
  expect "down" wake-board
  check woke
  [ "$(cat "$vm/.git/board-woken")" = woken ] || fail "woke: the record says '$(cat "$vm/.git/board-woken")'"
  check
  expect "just woken" quiet
  age_woken
  check
  expect "woken an hour ago" tell-assistant
  check told
  check
  expect "told" quiet
  age_woken
  check
  expect "told long ago" quiet
  monitor 101 "$wt"
  check
  expect "back up" running
  [ ! -e "$vm/.git/board-woken" ] || fail "running: the wake-up record is still there"
  : > "$stub/procs"
  check
  expect "down again" wake-board
  teardown
}

test_grace_period() {
  setup
  check woke
  local then stamp
  then=$(($(date +%s) - 45 * 60))
  stamp=$(date -u -d "@$then" +%Y-%m-%dT%H:%M:%SZ 2> /dev/null || date -u -r "$then" +%Y-%m-%dT%H:%M:%SZ)
  touch -d "$stamp" "$vm/.git/board-woken"
  check
  expect "woken 45 minutes ago" tell-assistant
  teardown
}

# piped DIR [ARG]: run the script as the task does, from standard input with
# BOARD_REPO set to DIR, in a folder outside any checkout.
piped() {
  out=$(cd "$t/plain" && STUB="$stub" PATH="$stub:$PATH" BOARD_CHECK_PAUSE=0 BOARD_REPO="$1" \
    bash -s ${2:+"$2"} < "$source_script" 2>&1)
  code=$?
}

test_board_repo() {
  setup
  piped "$vm"
  expect "piped, down" wake-board
  piped "$vm" woke
  [ "$(cat "$vm/.git/board-woken" 2> /dev/null)" = woken ] || fail "piped woke: no record in the main checkout's .git"
  piped "$wt" told
  [ "$(cat "$vm/.git/board-woken" 2> /dev/null)" = told ] || fail "piped told from a worktree: no record in the main checkout's .git"
  monitor 101 "$wt"
  piped "$vm"
  expect "piped, running" running
  piped "$t/plain"
  [ "$code" -eq 1 ] || fail "BOARD_REPO outside a checkout: exit $code, want 1"
  teardown
}

test_stop_clears_the_wake_up() {
  setup
  check woke
  check stop
  [ ! -e "$vm/.git/board-woken" ] || fail "stop: the wake-up record is still there"
  teardown
}

test_failed_start_still_reaches_the_assistant() {
  setup
  check
  expect "down" wake-board
  check woke
  check start
  [ -e "$vm/.git/board-woken" ] || fail "start: the wake-up record is gone before the monitor runs"
  age_woken
  check
  expect "started, but no monitor an hour later" tell-assistant
  teardown
}

test_stopped_clears_the_wake_up() {
  setup
  check woke
  : > "$vm/.git/board-stopped"
  check
  expect "stopped by hand" stopped
  [ ! -e "$vm/.git/board-woken" ] || fail "stopped: the wake-up record is still there"
  teardown
}

test_bad_arguments() {
  setup
  check nonsense
  [ "$code" -eq 2 ] || fail "an unknown command: exit $code, want 2"
  out=$(STUB="$stub" PATH="$stub:$PATH" bash "$vm/.claude/scripts/board-loop-check.sh" woke extra 2>&1)
  code=$?
  [ "$code" -eq 2 ] || fail "two arguments: exit $code, want 2"
  [ ! -e "$vm/.git/board-woken" ] || fail "two arguments: a record was written"
  teardown
}

test_outside_a_checkout() {
  setup
  mkdir -p "$t/plain/.claude/scripts"
  cp "$source_script" "$t/plain/.claude/scripts/"
  check "" "$t/plain"
  [ "$code" -eq 1 ] || fail "outside a checkout: exit $code, want 1"
  teardown
}

test_no_monitor
test_monitor_in_worktree
test_monitor_in_main_checkout_subfolder
test_check_from_worktree
test_how_it_runs
test_other_projects_monitor
test_look_alike_clone
test_not_a_checkout_or_gone
test_ours_among_others
test_second_look
test_stopped
test_wake_then_tell_then_quiet
test_stop_clears_the_wake_up
test_failed_start_still_reaches_the_assistant
test_stopped_clears_the_wake_up
test_grace_period
test_board_repo
test_bad_arguments
test_outside_a_checkout

if [ "$failed" -ne 0 ]; then
  exit 1
fi
echo "board-loop-check_test.sh: ok"
