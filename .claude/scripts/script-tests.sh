#!/usr/bin/env bash
# script-tests.sh TEST...: runs each shell test with bash in a worktree of a
# decoy repository, with only GIT_DIR set, to that worktree's git folder, as
# `git rebase -x` runs its command in a worktree (#631). A test that lets git
# follow GIT_DIR would change the checkout it runs in, or push to its origin.
# Fails when a test fails, or when the decoy or its local bare origin
# changed, and names the test.
set -uo pipefail

# shellcheck disable=SC2046 # one variable name per word
unset $(git rev-parse --local-env-vars)

decoy="$(mktemp -d)"
trap 'rm -rf "$decoy"' EXIT

d() { git -C "$decoy/repo" -c user.name=t -c user.email=t@t -c commit.gpgsign=false "$@"; }

if ! {
  git init -q -b main "$decoy/repo" &&
    d commit -q --allow-empty -m decoy &&
    git clone -q --bare "$decoy/repo" "$decoy/origin.git" &&
    d remote add origin "$decoy/origin.git" &&
    d fetch -q origin &&
    d worktree add -q -b wt "$decoy/wt"
}; then
  echo "script-tests: could not make the decoy repository" >&2
  exit 2
fi

# snapshot: a checksum of every file of the decoy, its origin included.
snapshot() {
  (cd "$decoy" && find . -type f -print0 | LC_ALL=C sort -z | xargs -0 shasum)
}

before="$(snapshot)"
failed=0
for test in "$@"; do
  abs="$(cd "$(dirname "$test")" && pwd)/$(basename "$test")"
  if ! (cd "$decoy/wt" && GIT_DIR="$decoy/repo/.git/worktrees/wt" bash "$abs"); then
    echo "FAIL: $test" >&2
    failed=1
  fi
  after="$(snapshot)"
  if [[ "$after" != "$before" ]]; then
    echo "FAIL: $test changed the repository in GIT_DIR, or its origin; clear git's environment at its start (#631)" >&2
    diff <(echo "$before") <(echo "$after") >&2
    before="$after"
    failed=1
  fi
done
exit "$failed"
