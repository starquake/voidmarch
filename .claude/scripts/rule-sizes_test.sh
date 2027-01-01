#!/usr/bin/env bash
# rule-sizes_test.sh: runs rule-sizes.sh on throwaway folders, at and just over
# each limit, and on this repository.
set -uo pipefail

# git rebase -x sets GIT_DIR in a worktree; git here must see only this test's repositories (#631).
# shellcheck disable=SC2046 # one variable name per word
unset $(git rev-parse --local-env-vars)

script="$(cd "$(dirname "$0")" && pwd)/rule-sizes.sh"
repo="$(cd "$(dirname "$0")/../.." && pwd)"
failed=0
t="$(mktemp -d)"
trap 'rm -rf "$t"' EXIT

fail() {
  echo "FAIL: $*" >&2
  failed=1
}

# fill FILE BYTES [CHAR]: FILE holds BYTES bytes of CHAR (one byte by default).
fill() {
  local file="$1" bytes="$2" char="${3:-x}" width
  mkdir -p "$(dirname "$file")"
  width=$(printf '%s' "$char" | wc -c | tr -d ' ')
  head -c "$((bytes / width))" < /dev/zero | tr '\0' 'x' | sed "s/x/$char/g" > "$file"
  [[ "$(wc -c < "$file" | tr -d ' ')" -eq "$bytes" ]] || fail "fill made $file the wrong size"
}

# run NAME WANT_STATUS: runs the script on $t/NAME into $out.
run() {
  local status
  out="$(bash "$script" "$t/$1" 2>&1)"
  status=$?
  [[ "$status" -eq "$2" ]] || fail "$1: exit $status, want $2: $out"
}

# has NAME TEXT: the last output contains TEXT.
has() {
  [[ "$out" == *"$2"* ]] || fail "$1: output should contain '$2', got: $out"
}

fill "$t/at/CLAUDE.md" 35000
fill "$t/at/.claude/skills/a/SKILL.md" 30000
fill "$t/at/.claude/skills/b/SKILL.md" 10
run at 0
has at "rule sizes: ok"

fill "$t/claude-over/CLAUDE.md" 35001
fill "$t/claude-over/.claude/skills/a/SKILL.md" 30000
run claude-over 1
has claude-over "CLAUDE.md is 35001 bytes, over its limit of 35000."
has claude-over "may raise a limit in"
has claude-over "with the reason in its body"
[[ "$out" != *"SKILL.md"* ]] || fail "claude-over: names a skill within its limit: $out"

fill "$t/skill-over/CLAUDE.md" 100
fill "$t/skill-over/.claude/skills/a/SKILL.md" 30000
fill "$t/skill-over/.claude/skills/b/SKILL.md" 30001
run skill-over 1
has skill-over ".claude/skills/b/SKILL.md is 30001 bytes, over its limit of 30000."
[[ "$out" != *"skills/a/"* ]] || fail "skill-over: names a skill within its limit: $out"

fill "$t/both-over/CLAUDE.md" 40000
fill "$t/both-over/.claude/skills/a/SKILL.md" 31000
run both-over 1
has both-over "CLAUDE.md is 40000 bytes"
has both-over ".claude/skills/a/SKILL.md is 31000 bytes"

# Bytes, not characters: 17,501 two-byte characters are 35,002 bytes, also
# in a UTF-8 locale, where counting characters would find 17,501.
fill "$t/bytes/CLAUDE.md" 35002 "é"
utf8="$(locale -a 2>/dev/null | grep -i -m1 -E '^(c|en_us)\.utf-?8$')"
[[ -n "$utf8" ]] || fail "no UTF-8 locale to test with"
LC_ALL="$utf8" run bytes 1
has bytes "CLAUDE.md is 35002 bytes"

fill "$t/no-skills/CLAUDE.md" 10
run no-skills 0

mkdir -p "$t/empty"
run empty 2
has empty "no CLAUDE.md"

out="$(bash "$script" "$repo" 2>&1)" || fail "this repository is over a limit: $out"

if [[ "$failed" -ne 0 ]]; then
  exit 1
fi
echo "rule-sizes.sh: ok"
