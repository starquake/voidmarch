#!/usr/bin/env bash
# script-tests_test.sh: runs script-tests.sh on small tests, one that keeps
# to its own repository and some that let git follow GIT_DIR, and checks its
# verdict (#631).
set -uo pipefail

# git rebase -x sets GIT_DIR in a worktree; git here must see only this test's repositories (#631).
# shellcheck disable=SC2046 # one variable name per word
unset $(git rev-parse --local-env-vars)

script="$(cd "$(dirname "$0")" && pwd)/script-tests.sh"
failed=0
t="$(mktemp -d)"
trap 'rm -rf "$t"' EXIT

fail() {
  echo "FAIL: $*" >&2
  failed=1
}

# write NAME BODY: a test script $t/NAME.sh that runs BODY.
write() {
  printf '#!/usr/bin/env bash\nset -uo pipefail\n%s\n' "$2" > "$t/$1.sh"
}

# run NAME...: runs script-tests.sh on the named tests, in $t, outside any
# repository, so a test that finds no GIT_DIR can't reach this one; sets $status.
run() {
  local names=() name
  for name in "$@"; do names+=("$t/$name.sh"); done
  (cd "$t" && bash "$script" "${names[@]}") > "$t/out" 2>&1
  status=$?
}

# want CASE STATUS [LINE...]: fails CASE unless the exit status is STATUS and
# the output has each LINE (a grep -F string).
want() {
  local name="$1" want_status="$2" line
  shift 2
  if [[ "$status" -ne "$want_status" ]]; then
    fail "$name: exit $status, want $want_status: $(cat "$t/out")"
  fi
  for line in "$@"; do
    grep -qF -- "$line" "$t/out" || fail "$name: no '$line' in: $(cat "$t/out")"
  done
}

own='# shellcheck disable=SC2046
unset $(git rev-parse --local-env-vars)
r="$(mktemp -d)"
git init -q -b main "$r"
git -C "$r" -c user.name=t -c user.email=t@t -c commit.gpgsign=false commit -q --allow-empty -m own
git -C "$r" config core.bare true
git clone -q --bare "$r" "$r/origin.git"
git -C "$r" push -q "$r/origin.git" HEAD:refs/pull/7/head
rm -rf "$r"'
write own "$own"
write sees '[[ -n "${GIT_DIR:-}" && -z "${GIT_WORK_TREE:-}" && -z "${GIT_INDEX_FILE:-}" ]] &&
  [[ "$(env -u GIT_DIR git rev-parse --absolute-git-dir)" -ef "$GIT_DIR" ]] &&
  git rev-parse -q --verify HEAD > /dev/null'
write bare 'git config core.bare true'
write push 'git push -q origin HEAD:refs/pull/7/head'
write init 'r="$(mktemp -d)"; git init -q "$r"; rm -rf "$r"'
write fails 'exit 1'
add='r="$(mktemp -d)"
echo x > "$r/f"
git -C "$r" add f
rm -rf "$r"'
write add "$add"
write addown '# shellcheck disable=SC2046
unset $(git rev-parse --local-env-vars)
r="$(mktemp -d)"
git init -q "$r"
echo x > "$r/f"
git -C "$r" add f || exit 1
rm -rf "$r"'

run own
want "a test that clears git's environment" 0

run sees
want "the tests run in the decoy's worktree, with GIT_DIR alone set, and a commit" 0

run bare
want "a test that sets core.bare through GIT_DIR" 1 "FAIL: $t/bare.sh changed the repository in GIT_DIR" "/config"

run push
want "a test that pushes to GIT_DIR's origin" 1 "FAIL: $t/push.sh changed the repository in GIT_DIR, or its origin" "origin.git/"

run init
want "a test whose git init follows GIT_DIR" 1 "FAIL: $t/init.sh changed"

run add
want "a test whose git -C add follows GIT_DIR, from its own folder" 1 "FAIL: $t/add.sh changed the repository in GIT_DIR"

run addown
want "the same add after clearing git's environment" 0

run fails
want "a failing test" 1 "FAIL: $t/fails.sh"

run bare own
want "a test after one that changed the decoy" 1 "FAIL: $t/bare.sh changed"
grep -qF "$t/own.sh" "$t/out" && fail "a test after one that changed the decoy is blamed too: $(cat "$t/out")"

# Under git rebase -x: GIT_DIR already points at another repository, which
# script-tests.sh itself must leave alone.
other="$t/other"
git init -q -b main "$other"
git -C "$other" -c user.name=t -c user.email=t@t -c commit.gpgsign=false commit -q --allow-empty -m other
config="$(cat "$other/.git/config")"
GIT_DIR="$other/.git" GIT_WORK_TREE="$other" run own
want "with GIT_DIR already set" 0
[[ "$(cat "$other/.git/config")" == "$config" ]] || fail "with GIT_DIR already set: its config changed"

if [[ "$failed" -ne 0 ]]; then
  exit 1
fi
echo "script-tests.sh: ok"
