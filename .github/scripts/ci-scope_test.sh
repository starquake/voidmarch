#!/usr/bin/env bash
# ci-scope_test.sh: runs ci-scope.sh in throwaway repositories against a stub
# curl, which answers with the runs each commit has, and checks when CI may
# skip the tests (#619, #668).
set -uo pipefail

# git rebase -x sets GIT_DIR in a worktree; git here must see only this test's repositories (#631).
# shellcheck disable=SC2046 # one variable name per word
unset $(git rev-parse --local-env-vars)

script="$(cd "$(dirname "$0")" && pwd)/ci-scope.sh"
failed=0
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/bin"
# The stub prints ~/runs/<sha>, or an empty list; API_FAIL makes it fail, and
# API_TEXT is printed instead of any list.
cat > "$work/bin/curl" <<'STUB'
#!/bin/sh
for url in "$@"; do :; done
echo "$url" >> "$WORK/calls"
[ -z "${API_FAIL:-}" ] || exit 22
if [ -n "${API_TEXT+x}" ]; then
  printf '%s' "$API_TEXT"
  exit 0
fi
sha="${url##*head_sha=}"
sha="${sha%%&*}"
printf '{"workflow_runs": ['
[ ! -f "$WORK/runs/$sha" ] || paste -sd , - < "$WORK/runs/$sha"
printf ']}\n'
STUB
chmod +x "$work/bin/curl"
export WORK="$work"

g() { git -C "$work/repo" -c user.name=t -c user.email=t@t -c commit.gpgsign=false "$@"; }

# setup starts a repository with one code commit and no runs.
setup() {
  rm -rf "$work/repo" "$work/runs"
  mkdir -p "$work/runs"
  git init -q -b main "$work/repo"
  commit internal/game/hub.go
}

# commit FILE: a commit on main that changes FILE.
commit() {
  mkdir -p "$work/repo/$(dirname "$1")"
  echo x >> "$work/repo/$1"
  g add "$1"
  g commit -q -m "$1"
}

# ran COMMIT STATUS CONCLUSION [EVENT] [BRANCH]: COMMIT has such a CI run.
ran() {
  local sha conclusion=null
  sha="$(g rev-parse "$1")"
  [[ "$3" == null ]] || conclusion="\"$3\""
  printf '{"head_sha": "%s", "head_branch": "%s", "event": "%s", "status": "%s", "conclusion": %s}\n' \
    "$sha" "${5:-main}" "${4:-push}" "$2" "$conclusion" >> "$work/runs/$sha"
}

# expect WANT EVENT WHAT [VAR=value...]: ci-scope.sh prints docs_only=WANT.
expect() {
  local want="$1" event="$2" what="$3" got
  shift 3
  : > "$work/calls"
  got="$(cd "$work/repo" && env PATH="$work/bin:$PATH" GITHUB_WORKSPACE="$work/repo" GH_TOKEN=t \
    GITHUB_API_URL=https://api.test GITHUB_REPOSITORY=o/r "$@" bash "$script" "$event" 2> "$work/err")" ||
    got="exit status $?"
  if [[ "$got" != "docs_only=$want" ]]; then
    echo "FAIL: $event, $what: got '$got', want docs_only=$want: $(cat "$work/err")" >&2
    failed=1
  fi
}

# A docs-only merge skips the tests when the code commit before it passed.
setup
commit internal/a.go
commit docs/a.md
ran HEAD^1 completed success
expect true push "after a commit that passed"
want="https://api.test/repos/o/r/actions/workflows/ci.yml/runs?head_sha=$(g rev-parse HEAD^1)&branch=main&per_page=100"
if [[ "$(cat "$work/calls")" != "$want" ]]; then
  echo "FAIL: asked '$(cat "$work/calls")', want '$want'" >&2
  failed=1
fi
expect false push "the API fails" API_FAIL=1
expect false push "the API answers with nothing" API_TEXT=
expect false push "the API answers with an error" 'API_TEXT={"message": "Not Found"}'
expect false push "no token" GH_TOKEN=

# A run started by hand on main counts; Dependabot's merges get only that one.
setup
commit internal/a.go
commit docs/a.md
ran HEAD^1 completed success workflow_dispatch
expect true push "after a dispatched run that passed"

# Any other end of that run, or none, runs everything.
for state in "completed cancelled" "completed failure" "completed timed_out" "completed skipped" \
  "in_progress null" "queued null"; do
  setup
  commit internal/a.go
  commit docs/a.md
  # shellcheck disable=SC2086 # two words
  ran HEAD^1 $state
  ran HEAD completed success
  expect false push "after a commit whose run is $state"
done
setup
commit internal/a.go
commit docs/a.md
expect false push "after a commit with no run, or an expired one"

# One passed run is enough, whatever the others did.
ran HEAD^1 completed cancelled
ran HEAD^1 completed success workflow_dispatch
expect true push "after a cancelled run and one that passed"

# A release tag's run has no tests, and a pull request's is not main's.
setup
commit internal/a.go
commit docs/a.md
ran HEAD^1 completed success push v1.2.0
ran HEAD^1 completed success pull_request
expect false push "only a tag's and a pull request's run passed"

# Several docs-only commits in a row: only the code commit before them counts,
# since a docs-only commit's own run may have skipped the tests.
setup
commit internal/a.go
commit docs/a.md
commit README.md
commit .claude/skills/x/SKILL.md
ran HEAD~1 completed success
ran HEAD~2 completed success
ran HEAD~3 completed cancelled
expect false push "three docs-only commits after a cancelled run"
ran HEAD~3 completed success workflow_dispatch
ran HEAD~1 completed cancelled
expect true push "three docs-only commits after a run that passed"

# Only the newest code commit counts, not one before it.
setup
commit internal/a.go
commit internal/b.go
commit docs/a.md
ran HEAD~2 completed success
expect false push "the code commit before the newest one passed"

# A history that ends before the newest code commit runs everything.
setup
commit internal/a.go
commit docs/a.md
commit docs/b.md
commit docs/c.md
for c in HEAD HEAD~1 HEAD~2 HEAD~3; do ran "$c" completed success; done
mv "$work/repo" "$work/full"
git clone -q --depth 3 "file://$work/full" "$work/repo"
rm -rf "$work/full"
expect false push "the code commit is not in the checkout"

# A commit with code runs everything, without a question to the API.
setup
commit internal/a.go
ran HEAD^1 completed success
expect false push "a code commit"
commit docs/a.md
ran HEAD^1 completed cancelled
expect true pull_request "a docs-only pull request never asks for a run" API_FAIL=1
expect false schedule "the daily run"
expect false workflow_dispatch "a run started by hand"
if [[ -s "$work/calls" ]]; then
  echo "FAIL: a run that needs no answer asked the API: $(cat "$work/calls")" >&2
  failed=1
fi

# A pull request's merge commit counts whole, against main's side.
setup
g checkout -q -b pr
commit internal/a.go
commit docs/a.md
g checkout -q main
commit docs/b.md
g merge -q --no-ff -m merge pr
expect false pull_request "a pull request with code under docs"

# No commit before this one: git diff fails, and everything runs.
setup
g checkout -q --orphan alone
g commit -q -m alone
expect false push "a commit without a parent"
expect false pull_request "a commit without a parent"

if [[ "$failed" -ne 0 ]]; then
  exit 1
fi
echo "ci-scope.sh: ok"
