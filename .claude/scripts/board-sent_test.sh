#!/usr/bin/env bash
# board-sent_test.sh: runs board-sent.sh in a throwaway repository with a
# worktree, and checks what it prints and the list it keeps.
set -uo pipefail

# git rebase -x sets GIT_DIR in a worktree; git here must see only this test's repositories (#631).
# shellcheck disable=SC2046 # one variable name per word
unset $(git rev-parse --local-env-vars)

source_script="$(cd "$(dirname "$0")" && pwd)/board-sent.sh"
failed=0
root="$(mktemp -d)" || exit 1
trap 'rm -rf "$root"' EXIT

fail() {
  echo "FAIL: $*" >&2
  failed=1
}

HEAD1=1111111111111111111111111111111111111111
HEAD2=3333333333333333333333333333333333333333
TAB=$'\t'
TEST="test:602:$HEAD1:2026-12-31T11:00:00Z${TAB}TEST #602 Change 602 (#413): ..."
START="start:630::2026-12-30T07:00:00Z${TAB}START #630 Ticket 630."

# setup: a repository with a worktree, each with a copy of the script.
setup() {
  t="$(cd "$(mktemp -d "$root/XXXXXX")" && pwd -P)"
  vm="$t/voidmarch"
  git init -q "$vm"
  git -C "$vm" -c user.name=test -c user.email=test@example.com -c commit.gpgsign=false \
    commit -q --allow-empty -m init
  wt="$vm/.claude/worktrees/board"
  git -C "$vm" worktree add -q --detach "$wt"
  mkdir -p "$vm/.claude/scripts" "$wt/.claude/scripts"
  cp "$source_script" "$vm/.claude/scripts/"
  cp "$source_script" "$wt/.claude/scripts/"
}

teardown() {
  rm -rf "$t"
}

# sent CHECKOUT COMMAND LINES: runs the script in CHECKOUT with LINES on
# stdin, keeping stdout in $out and the exit status in $code.
sent() {
  out=$(printf '%s' "$3" | bash "$1/.claude/scripts/board-sent.sh" "$2" 2> /dev/null)
  code=$?
}

# want NAME LINES: the last run printed exactly LINES and exited 0.
want() {
  if [[ "$code" -ne 0 || "$out" != "$2" ]]; then
    fail "$1: got '$out' (exit $code), want '$2'"
  fi
}

# want_list NAME KEYS: the list of what was sent holds exactly KEYS.
want_list() {
  local got=""
  [[ ! -e "$vm/.git/board-sent" ]] || got="$(cat "$vm/.git/board-sent")"
  if [[ "$got" != "$2" ]]; then
    fail "$1: the list holds '$got', want '$2'"
  fi
}

setup
sent "$vm" new "$TEST"$'\n'"$START"$'\n'
want "nothing sent yet" "$TEST"$'\n'"$START"
sent "$vm" new "$TEST"$'\n'"$START"$'\n'
want "new records nothing" "$TEST"$'\n'"$START"
want_list "new records nothing" ""
# Each new replaces what waits to be recorded.
sent "$wt" new "$TEST"$'\n'
want "new in a worktree" "$TEST"
sent "$vm" add ""
want "add" ""
want_list "add records what the last new printed, in the main checkout's .git" \
  "test:602:$HEAD1:2026-12-31T11:00:00Z"
if [[ -e "$vm/.git/board-sent.pending" ]]; then
  fail "add leaves the pending lines behind"
fi
sent "$vm" add ""
want "add with nothing pending" ""
want_list "add with nothing pending" "test:602:$HEAD1:2026-12-31T11:00:00Z"
sent "$vm" new "$TEST"$'\n'"$START"$'\n'
want "sent from a worktree, read in the main checkout" "$START"
sent "$wt" new "${TEST/$HEAD1/$HEAD2}"$'\n'
want "a new commit makes it new again" "${TEST/$HEAD1/$HEAD2}"
sent "$wt" new "${TEST/11:00:00Z/12:00:00Z}"$'\n'
want "a new comment makes it new again" "${TEST/11:00:00Z/12:00:00Z}"
# What printf '%s\n' "$w" gives when nothing waits.
sent "$vm" new $'\n'
want "an empty line" ""
sent "$vm" add ""
want_list "an empty line records nothing" "test:602:$HEAD1:2026-12-31T11:00:00Z"
teardown

# add reads only what new kept, never its input.
setup
sent "$vm" add "$TEST"$'\n'
want "add with lines on its input" ""
want_list "add with lines on its input" ""
sent "$vm" new "$START"$'\n'
sent "$vm" add "$TEST"$'\n'
want_list "add with other lines on its input than were kept" "start:630::2026-12-30T07:00:00Z"
teardown

setup
sent "$vm" new "$START"$'\n'
sent "$vm" new "$TEST"$'\n'"no key here"$'\n'
if [[ "$code" -ne 1 || -n "$out" ]]; then
  fail "a line with no key: got '$out' (exit $code), want nothing and exit 1"
fi
sent "$vm" new "${TAB}START #630"$'\n'
if [[ "$code" -ne 1 || -n "$out" ]]; then
  fail "an empty key: got '$out' (exit $code), want nothing and exit 1"
fi
sent "$vm" add ""
want_list "a failed new leaves nothing to record" ""
teardown

setup
for i in $(seq 1 1005); do printf 'k%s\tline %s\n' "$i" "$i"; done > "$t/many"
bash "$vm/.claude/scripts/board-sent.sh" new < "$t/many" > /dev/null
bash "$vm/.claude/scripts/board-sent.sh" add < /dev/null
if [[ "$(wc -l < "$vm/.git/board-sent" | tr -d ' ')" != 1000 || "$(head -n 1 "$vm/.git/board-sent")" != k6 ]]; then
  fail "the list keeps the last 1000 keys: $(wc -l < "$vm/.git/board-sent") lines, first $(head -n 1 "$vm/.git/board-sent")"
fi
teardown

# The steps of a build (#640): kept by `step`, printed by `new`, recorded by `add`.
STARTED="step:640:started${TAB}STEP #640 build started: Tell each step."
REVIEW="step:640:review${TAB}STEP #640 in review: PR 645."
MERGED="step:640:merged${TAB}STEP #640 merged: PR 645."

# step CHECKOUT ARGS...: records a step in CHECKOUT, which prints nothing.
step() {
  local checkout="$1"
  shift
  out=$(bash "$checkout/.claude/scripts/board-sent.sh" step "$@" 2> /dev/null < /dev/null)
  code=$?
}

setup
# A list from before the steps existed.
printf 'start:630::2026-12-30T07:00:00Z\n' > "$vm/.git/board-sent"
step "$vm" started 640 "Tell each step."
want "step prints nothing" ""
step "$wt" review 640 "PR 645."
want "step in a worktree" ""
want_list "step records nothing as sent" "start:630::2026-12-30T07:00:00Z"
sent "$vm" new "$START"$'\n'"$TEST"$'\n'
want "the steps of a pass and what waits share one message" "$STARTED"$'\n'"$REVIEW"$'\n'"$TEST"
# The message failed: no add.
sent "$wt" new $'\n'
want "a failed message's steps come again" "$STARTED"$'\n'"$REVIEW"
# A step between new and add was not in the message.
step "$vm" merged 640 "PR 645."
# The same step again, while its message is under way.
step "$vm" started 640 "Tell each step."
sent "$vm" add ""
want_list "add records the steps the message carried" \
  "start:630::2026-12-30T07:00:00Z"$'\n'"step:640:started"$'\n'"step:640:review"
sent "$vm" new $'\n'
want "a step between new and add comes with the next message" "$MERGED"
sent "$vm" add ""
# The card went back to Build and is built again.
step "$vm" started 640 "Another title."
want "a step that was sent before" ""
step "$vm" review 640 "PR 650."
sent "$vm" new $'\n'
want "a step is sent once, also when the ticket is built again" ""
step "$vm" started 64 "Another ticket."
step "$vm" started 64 "Another ticket, twice."
sent "$vm" new $'\n'
want "another ticket's step, recorded twice" "step:64:started${TAB}STEP #64 build started: Another ticket."
teardown

# A step told long ago doesn't come back when its key leaves the list.
setup
step "$vm" started 640 "Tell each step."
sent "$vm" new $'\n'
sent "$vm" add ""
for i in $(seq 1 1005); do printf 'k%s\tline %s\n' "$i" "$i"; done > "$t/many"
bash "$vm/.claude/scripts/board-sent.sh" new < "$t/many" > /dev/null
bash "$vm/.claude/scripts/board-sent.sh" add < /dev/null
sent "$vm" new $'\n'
want "a sent step whose key left the list" ""
teardown

# A bad line fails new, and keeps the step for the next one.
setup
step "$vm" started 640 "Tell each step."
sent "$vm" new "no key here"$'\n'
if [[ "$code" -ne 1 || -n "$out" ]]; then
  fail "a line with no key beside a step: got '$out' (exit $code), want nothing and exit 1"
fi
sent "$vm" add ""
sent "$vm" new $'\n'
want "a failed new keeps the step" "$STARTED"
teardown

# `ready` is no step: the TEST line of `board.sh waiting` tells it.
setup
step_usage() {
  step "$vm" "$@"
  if [[ "$code" -ne 2 || -n "$out" ]]; then
    fail "step $*: got '$out' (exit $code), want nothing and exit 2"
  fi
}
step_usage ready 640 "PR 645."
step_usage started
step_usage started 640
step_usage started 640 ""
step_usage started "#640" "Tell each step."
step_usage started 640 "two"$'\n'"lines"
step_usage started 640 Tell each
sent "$vm" new $'\n'
want "a refused step keeps nothing" ""
teardown

setup
mkdir -p "$t/plain"
out=$(printf '%s\n' "$TEST" | BOARD_REPO="$t/plain" bash "$vm/.claude/scripts/board-sent.sh" new 2> /dev/null)
code=$?
if [[ "$code" -ne 1 || -n "$out" ]]; then
  fail "not in a git checkout: got '$out' (exit $code), want nothing and exit 1"
fi
for args in "" "add extra"; do
  # shellcheck disable=SC2086 # split on purpose
  bash "$vm/.claude/scripts/board-sent.sh" $args < /dev/null > /dev/null 2>&1
  if [[ $? -ne 2 ]]; then
    fail "bad arguments '$args': want exit 2"
  fi
done
teardown

if [[ "$failed" -ne 0 ]]; then
  exit 1
fi
echo "board-sent_test.sh: ok"
