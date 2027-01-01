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
