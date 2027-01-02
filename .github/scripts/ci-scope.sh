#!/usr/bin/env bash
# ci-scope.sh EVENT: from each job of ci.yml, in its checkout, whether the run
# may skip the game's tests and builds. Prints docs_only=true or
# docs_only=false, with the reason on standard error.
#
# It compares HEAD with HEAD^1: main's side of a pull request's merge commit,
# so the whole pull request counts, or the commit before a squash merge on
# main. docs-only.sh says whether that change is docs-only (#619).
#
# On main (a push) that is not enough: this run publishes the whole tree, and
# it may just have cancelled the run of the merge before it. So it skips only
# when the newest earlier commit with code passed a CI run of its own on main
# (#668). Whatever it can't find out runs everything: a run that is missing,
# expired or not finished, an API error, or a checkout whose history ends
# before that commit.
#
# It reads from its environment, for a push only:
#   GH_TOKEN           a token with actions: read
#   GITHUB_API_URL, GITHUB_REPOSITORY, set by GitHub
# It uses only git, curl and node: Playwright's image has no gh or jq.
set -euo pipefail

if [[ $# -ne 1 ]]; then
  echo "usage: ci-scope.sh EVENT" >&2
  exit 2
fi
event="$1"
docs_only="$(cd "$(dirname "$0")" && pwd)/docs-only.sh"

# The checkout's owner differs from the user in the e2e containers.
g() { git -c safe.directory="${GITHUB_WORKSPACE:-$PWD}" "$@"; }

everything() {
  echo "ci-scope.sh: runs everything: $*" >&2
  echo "docs_only=false"
  exit 0
}

# scope COMMIT: prints docs-only.sh's verdict on COMMIT's change, and fails
# when git can't tell what it changed.
scope() {
  local files
  files="$(g diff --name-only --no-renames "$1^1" "$1")" || return 1
  printf '%s\n' "$files" | bash "$docs_only" "$event"
}

# passed SHA: a push or a dispatched run of CI on main passed for SHA. A tag's
# run has the same SHA and event, but runs no tests.
passed() {
  curl -fsS --retry 2 --max-time 20 \
    -H "Authorization: Bearer $GH_TOKEN" -H "Accept: application/vnd.github+json" \
    "$GITHUB_API_URL/repos/$GITHUB_REPOSITORY/actions/workflows/ci.yml/runs?head_sha=$1&branch=main&per_page=100" |
    node -e '
      const runs = JSON.parse(require("fs").readFileSync(0, "utf8")).workflow_runs.filter((r) =>
        r.head_sha === process.argv[1] && r.head_branch === "main" &&
        (r.event === "push" || r.event === "workflow_dispatch"));
      console.error("its runs on main:", runs.map((r) => r.conclusion ?? r.status).join(", ") || "none");
      process.exit(runs.some((r) => r.status === "completed" && r.conclusion === "success") ? 0 : 1);
    ' "$1"
}

if ! verdict="$(scope HEAD)"; then
  echo "::warning::git diff failed, so this job runs everything" >&2
  everything "git diff failed"
fi
if [[ "$event" == push && "$verdict" == docs_only=true ]]; then
  [[ -n "${GH_TOKEN:-}" ]] || everything "GH_TOKEN is not set"
  code=HEAD^1
  while :; do
    earlier="$(scope "$code")" || everything "the newest earlier commit with code is not in this checkout"
    [[ "$earlier" == docs_only=true ]] || break
    code="$code^1"
  done
  sha="$(g rev-parse --verify "$code")"
  echo "ci-scope.sh: the newest earlier commit with code is $sha" >&2
  passed "$sha" || everything "no CI run on main is known to have passed for $sha"
fi
echo "$verdict"
