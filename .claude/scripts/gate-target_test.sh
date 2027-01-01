#!/usr/bin/env bash
# gate-target_test.sh: checks which make target the local gate picks (#619),
# in a throwaway repository whose origin/main is its first commit.
set -uo pipefail

# git rebase -x sets GIT_DIR in a worktree; git here must see only this test's repositories (#631).
# shellcheck disable=SC2046 # one variable name per word
unset $(git rev-parse --local-env-vars)

script="$(cd "$(dirname "$0")" && pwd)/gate-target.sh"
failed=0
repo="$(mktemp -d)"
trap 'rm -rf "$repo"' EXIT

g() { git -C "$repo" -c user.name=t -c user.email=t@t -c commit.gpgsign=false "$@"; }

# reset: a repository at origin/main with one file in each kind of place.
reset() {
  rm -rf "$repo" && mkdir -p "$repo" || exit 1
  g init -q -b main
  mkdir -p "$repo/docs" "$repo/internal" "$repo/.claude"
  echo a > "$repo/docs/design.md"
  echo a > "$repo/internal/hub.go"
  echo a > "$repo/README.md"
  g add -A && g commit -q -m base
  g update-ref refs/remotes/origin/main HEAD
}

# expect WANT CASE: gate-target.sh, run in the repository, prints WANT.
expect() {
  local want="$1" got
  got="$(cd "$repo" && bash "$script" 2> /dev/null)"
  if [[ "$got" != "$want" ]]; then
    echo "FAIL: $2: got '$got', want '$want'" >&2
    failed=1
  fi
}

reset
expect check "no change at all"

reset
echo b >> "$repo/docs/design.md" && g commit -qam docs
expect test-scripts "a committed docs change"

reset
echo b >> "$repo/README.md" && echo b > "$repo/.claude/x.md"
expect test-scripts "an uncommitted and an untracked docs change"

reset
echo b >> "$repo/docs/design.md" && g commit -qam docs
echo b >> "$repo/internal/hub.go"
expect check "a committed docs change and an uncommitted game change"

reset
echo b >> "$repo/docs/design.md" && g commit -qam docs
echo b >> "$repo/internal/hub.go" && g add internal/hub.go
expect check "a staged game change"

reset
echo b >> "$repo/docs/design.md" && g commit -qam docs
echo b > "$repo/internal/new.go"
expect check "an untracked game file"

reset
g rm -q internal/hub.go && g commit -qm gone
expect check "a deleted game file"

reset
g mv internal/hub.go docs/hub.md && g commit -qm moved
expect check "a game file moved into docs"

reset
echo b >> "$repo/docs/design.md" && g commit -qam docs
g update-ref -d refs/remotes/origin/main
expect check "no origin/main"

if [[ "$(cd / && bash "$script" 2> /dev/null)" != check ]]; then
  echo "FAIL: outside a repository: want check" >&2
  failed=1
fi

if [[ "$failed" -ne 0 ]]; then
  exit 1
fi
echo "gate-target.sh: ok"
