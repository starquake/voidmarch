#!/usr/bin/env bash
# board-sent_test.sh: runs board-sent.sh in a throwaway repository with a
# worktree, and checks what it prints and the list it keeps.
set -uo pipefail

source_script="$(cd "$(dirname "$0")" && pwd)/board-sent.sh"
failed=0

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
  t="$(cd "$(mktemp -d)" && pwd -P)"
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

setup
sent "$vm" new "$TEST"$'\n'"$START"$'\n'
want "nothing sent yet" "$TEST"$'\n'"$START"
sent "$vm" new "$TEST"$'\n'"$START"$'\n'
want "new records nothing" "$TEST"$'\n'"$START"
sent "$wt" add "$TEST"$'\n'
want "add" ""
if [[ "$(cat "$vm/.git/board-sent")" != "test:602:$HEAD1:2026-12-31T11:00:00Z" ]]; then
  fail "the list is not in the .git folder of the main checkout: $(ls -a "$vm/.git")"
fi
sent "$vm" new "$TEST"$'\n'"$START"$'\n'
want "sent from a worktree, read in the main checkout" "$START"
sent "$wt" new "${TEST/$HEAD1/$HEAD2}"$'\n'
want "a new commit makes it new again" "${TEST/$HEAD1/$HEAD2}"
sent "$wt" new "${TEST/11:00:00Z/12:00:00Z}"$'\n'
want "a new comment makes it new again" "${TEST/11:00:00Z/12:00:00Z}"
sent "$vm" new ""
want "no lines" ""
teardown

setup
sent "$vm" new "$TEST"$'\n'"no key here"$'\n'
if [[ "$code" -ne 1 || -n "$out" ]]; then
  fail "a line with no key: got '$out' (exit $code), want nothing and exit 1"
fi
sent "$vm" add "${TAB}START #630"$'\n'
if [[ "$code" -ne 1 || -e "$vm/.git/board-sent" ]]; then
  fail "an empty key: exit $code, want 1 and no list"
fi
teardown

setup
for i in $(seq 1 1005); do printf 'k%s\tline %s\n' "$i" "$i"; done > "$t/many"
bash "$vm/.claude/scripts/board-sent.sh" add < "$t/many"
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
bash "$vm/.claude/scripts/board-sent.sh" < /dev/null > /dev/null 2>&1
if [[ $? -ne 2 ]]; then
  fail "no command: want exit 2"
fi
teardown

if [[ "$failed" -ne 0 ]]; then
  exit 1
fi
echo "board-sent_test.sh: ok"
