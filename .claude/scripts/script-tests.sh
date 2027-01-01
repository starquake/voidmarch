#!/usr/bin/env bash
# script-tests.sh TEST...: runs each shell test with bash in a worktree of a
# decoy repository, with only GIT_DIR set, to that worktree's git folder, as
# `git rebase -x` runs its command in a worktree (#631). A test that lets git
# follow GIT_DIR would change the checkout it runs in, or push to its origin.
# Each test gets an empty TMPDIR of its own (#633). Fails when a test fails,
# when the decoy or its local bare origin changed, or when the test left
# something in its TMPDIR, and names the test.
set -uo pipefail

# shellcheck disable=SC2046 # one variable name per word
unset $(git rev-parse --local-env-vars)

root="$(mktemp -d)" || exit 2
trap 'rm -rf "$root"' EXIT
decoy="$root/decoy"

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

# macOS's mktemp ignores TMPDIR unless it gets a template or -p, so the tests
# find this one first on PATH. A template is used as it is.
mkdir -p "$root/bin" "$root/tmp"
cat > "$root/bin/mktemp" << STUB
#!/bin/sh
for arg in "\$@"; do
  case "\$arg" in
    -t | -dt) break ;;
    -*) ;;
    *) exec "$(command -v mktemp)" "\$@" ;;
  esac
done
exec "$(command -v mktemp)" -p "\${TMPDIR:-/tmp}" "\$@"
STUB
chmod +x "$root/bin/mktemp"

# snapshot: a checksum of every file of the decoy, its origin included.
snapshot() {
  (cd "$decoy" && find . -type f -print0 | LC_ALL=C sort -z | xargs -0 shasum)
}

before="$(snapshot)"
failed=0
for test in "$@"; do
  abs="$(cd "$(dirname "$test")" && pwd)/$(basename "$test")"
  tmp="$(mktemp -d "$root/tmp/XXXXXX")" || exit 2
  if ! (cd "$decoy/wt" && GIT_DIR="$decoy/repo/.git/worktrees/wt" TMPDIR="$tmp" PATH="$root/bin:$PATH" bash "$abs"); then
    echo "FAIL: $test" >&2
    failed=1
  fi
  left="$(ls -A "$tmp")"
  if [[ -n "$left" ]]; then
    echo "FAIL: $test left something in TMPDIR, $(wc -l <<< "$left" | tr -d ' ') in all; remove it in a trap on EXIT (#633):" >&2
    head -n 5 <<< "$left" >&2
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
