#!/usr/bin/env bash
# merge-gate_test.sh: runs merge-gate.sh against a stub gh that answers from
# files, and checks its verdict and what it says.
set -uo pipefail

# git rebase -x sets GIT_DIR in a worktree; git here must see only this test's repositories (#631).
# shellcheck disable=SC2046 # one variable name per word
unset $(git rev-parse --local-env-vars)

script="$(cd "$(dirname "$0")" && pwd)/merge-gate.sh"
old_sha=2222222222222222222222222222222222222222
failed=0
root="$(mktemp -d)" || exit 1
trap 'rm -rf "$root"' EXIT

fail() {
  echo "FAIL: $*" >&2
  failed=1
}

# setup: a stub gh answering from files in $stub, filled with a plain PR by
# starquake-bot that changes a.go, reviewed at its head. A file holding ERROR
# makes that call fail.
setup() {
  stub="$(mktemp -d "$root/XXXXXX")"
  work=""
  head_sha=1111111111111111111111111111111111111111
  cat > "$stub/gh" << 'STUB'
#!/bin/sh
echo "gh $*" >> "$STUB/calls"
answer() {
  [ -f "$STUB/$1" ] || exit 1
  [ "$(cat "$STUB/$1")" != ERROR ] || exit 1
  cat "$STUB/$1"
  exit 0
}
args="$*"
case "$args" in
  "api graphql"*) answer pr.json ;;
  *"/contents/.github/CODEOWNERS"*) answer codeowners ;;
  *"/pulls/"*"/files"*) answer files.json ;;
  *"/rulesets/24078077") answer ruleset.json ;;
  *"/rulesets") answer rulesets.json ;;
esac
exit 1
STUB
  chmod +x "$stub/gh"
  echo '[{"id": 9, "name": "tags"}, {"id": 24078077, "name": "main"}]' > "$stub/rulesets.json"
  ruleset active true
  pr '{}'
  printf '%s\n' '# owners' '/.github/ @starquake' '/CLAUDE.md @starquake' > "$stub/codeowners"
  files a.go
}

# reviewed_body SHA [HEADING]: a PR body recording a review of SHA under HEADING.
reviewed_body() {
  printf '## Where to look\n\nNothing.\n\n## %s\n\nReviewed at %s. None found.\n' \
    "${2:-Found in review}" "$1" | jq -Rs '{body: .}'
}

# pr OVERRIDES: the PR, with the JSON object OVERRIDES merged over the plain one,
# which closes one ticket with no milestone.
pr() {
  jq -n --arg head "$head_sha" --argjson over "$1" --argjson closes "$(closes "$(ticket 5)")" '{data: {repository: {
    milestones: {totalCount: 3, nodes: [{title: "v2.0.0"}, {title: "v1.2.0"}, {title: "v1.3.0"}]}, pullRequest: ({
    state: "OPEN", headRefOid: $head, baseRefName: "main", changedFiles: 1,
    reviewDecision: null, body: "## Found in review\n\nReviewed at \($head).\n",
    author: {__typename: "User", login: "starquake-bot"},
    headRepository: {nameWithOwner: "starquake/voidmarch"},
    labels: {nodes: []}, comments: {nodes: []}, reviews: {nodes: []},
    timelineItems: {pageInfo: {hasPreviousPage: false}, nodes: []}} + $closes + $over)}}}' > "$stub/pr.json"
}

# ticket NUMBER [MILESTONE] [PARENT] [STATE]: a ticket in MILESTONE (none when
# empty), which is open unless STATE says otherwise. PARENT is another ticket.
ticket() {
  jq -n --argjson n "$1" --arg m "${2:-}" --argjson p "${3:-null}" --arg s "${4:-OPEN}" '{number: $n,
    repository: {nameWithOwner: "starquake/voidmarch"},
    milestone: (if $m == "" then null else {title: $m, state: $s} end), parent: $p}'
}

# closes TICKET...: the PR closes these tickets, as OVERRIDES-style JSON.
closes() {
  printf '%s\n' "$@" | jq -s '{closingIssuesReferences: {totalCount: length, nodes: .}}'
}

# edit_pr FILTER: the jq FILTER run on the whole answer about the PR.
edit_pr() {
  jq "$1" "$stub/pr.json" > "$stub/pr.tmp" && mv "$stub/pr.tmp" "$stub/pr.json"
}

# open_milestones TITLE...: the repository's open milestones.
open_milestones() {
  edit_pr ".data.repository.milestones = $(jq -nc '{totalCount: ($ARGS.positional | length),
    nodes: [$ARGS.positional[] | {title: .}]}' --args -- "$@")"
}

# ruleset ENFORCEMENT CODE_OWNER [OVERRIDES]: the live ruleset main, as the API
# shows it to an account that can't bypass it, with OVERRIDES merged over it.
ruleset() {
  local over='{}'
  [[ $# -lt 3 ]] || over="$3"
  jq -n --arg e "$1" --argjson c "$2" --argjson over "$over" '{name: "main", target: "branch",
    enforcement: $e, current_user_can_bypass: "never",
    conditions: {ref_name: {exclude: [], include: ["~DEFAULT_BRANCH"]}},
    rules: [
      {type: "deletion"},
      {type: "pull_request", parameters: {required_approving_review_count: 0, require_code_owner_review: $c}}]}
    + $over' > "$stub/ruleset.json"
}

# files PATH...: the PR changes these files.
files() {
  printf '%s\n' "$@" | jq -R '{filename: .}' | jq -s . > "$stub/files.json"
}

# approved_at STATE SHA [SUBMITTED]: @starquake's latest review.
approved_at() {
  printf '{"reviews": {"nodes": [{"state": "%s", "submittedAt": "%s", "commit": {"oid": "%s"}}]}}' \
    "$1" "${3:-2026-11-28T10:00:00Z}" "$2"
}

# dismissed_by ACTOR AT [STALE] [REVIEWER]: a review by REVIEWER (starquake
# unless given) dismissed by ACTOR at AT; STALE "stale" when a push did it.
dismissed_by() {
  jq -n --arg actor "$1" --arg at "$2" --arg stale "${3:-}" --arg reviewer "${4:-starquake}" '{
    createdAt: $at,
    actor: (if $actor == "null" then null else {login: $actor} end),
    pullRequestCommit: (if $stale == "stale" then {id: "PRC_1"} else null end),
    review: (if $reviewer == "null" then null else {author: {login: $reviewer}} end)}'
}

# timeline EVENT...: the PR's review dismissals, merged into OVERRIDES-style JSON.
timeline() {
  printf '%s\n' "$@" | jq -s '{timelineItems: {pageInfo: {hasPreviousPage: false}, nodes: .}}'
}

# gitrepos: a bare origin whose main has one commit, a clone of it in $work
# for the script to run in, and $seed to make commits in and push from.
gitrepos() {
  local g
  g="$(mktemp -d "$root/XXXXXX")"
  seed="$g/seed"
  work="$g/work"
  git init -q -b main "$seed"
  commit base.txt base
  git clone -q --bare "$seed" "$g/origin.git"
  git -C "$g/origin.git" config uploadpack.allowAnySHA1InWant true
  sg remote add origin "$g/origin.git"
  git clone -q "$g/origin.git" "$work"
}

sg() {
  git -C "$seed" -c user.name=test -c user.email=test@example.com -c commit.gpgsign=false "$@"
}

# commit FILE TEXT: writes TEXT to FILE in $seed and commits it.
commit() {
  echo "$2" > "$seed/$1"
  sg add "$1"
  sg commit -q -m "Write $2 to $1"
}

# push_pr: pushes $seed's HEAD as PR 7's head, and points the PR at it.
push_pr() {
  sg push -q --force origin "HEAD:refs/pull/7/head"
  head_sha="$(sg rev-parse HEAD)"
}

# run [ARGS...]: runs the script with the stub first on PATH, in $work if it
# is set; sets $status.
run() {
  (cd "${work:-$stub}" && env STUB="$stub" PATH="$stub:$PATH" bash "$script" "${@-7}") > "$stub/out" 2>&1
  status=$?
}

# want NAME STATUS [LINE...]: fails NAME unless the exit status is STATUS and
# the output has each LINE (a grep -E pattern).
want() {
  local name="$1" want_status="$2" line
  shift 2
  if [[ "$status" -ne "$want_status" ]]; then
    fail "$name: exit $status, want $want_status: $(cat "$stub/out")"
  fi
  for line in "$@"; do
    if ! grep -Eq -- "$line" "$stub/out"; then
      fail "$name: no line matching '$line' in: $(cat "$stub/out")"
    fi
  done
}

# want_not NAME LINE: fails NAME if the output has LINE.
want_not() {
  if grep -Eq -- "$2" "$stub/out"; then
    fail "$1: unexpected '$2' in: $(cat "$stub/out")"
  fi
}

setup
run
want plain 0 "^head: $head_sha\$" '^verdict: merge$'
want_not plain '^sensitive:'

setup
run x
want usage 2

setup
echo ERROR > "$stub/pr.json"
run
want "PR read fails" 1 '^hold: could not read #7' '^verdict: hold$'

setup
pr '{"state": "MERGED"}'
run
want closed 1 '^hold: #7 is MERGED'

setup
pr '{"baseRefName": "release"}'
run
want "base other than main" 1 "^hold: #7 merges into 'release', not main" '^verdict: hold$'

setup
pr '{"labels": {"nodes": [{"name": "dependencies"}, {"name": "hold"}]}}'
run
want "labeled hold" 1 '^hold: #7 is labeled hold'

setup
pr '{"labels": {"nodes": [{"name": "dependencies"}]}}'
run
want "other labels" 0

setup
pr "$(approved_at CHANGES_REQUESTED "$head_sha")"
run
want "changes requested" 1 '^hold: @starquake requested changes'

setup
files .github/workflows/ci.yml
pr "$(approved_at CHANGES_REQUESTED "$head_sha")"
run
want "changes requested on a sensitive PR" 1 '^hold: @starquake requested changes'

# both A B: the JSON objects A and B merged.
both() {
  jq -n --argjson a "$1" --argjson b "$2" '$a + $b'
}

# @starquake requested changes at 10:00, and the review now reads DISMISSED.
cr_dismissed() {
  pr "$(both "$(approved_at DISMISSED "$head_sha" 2026-11-28T10:00:00Z)" "$(timeline "$@")")"
}

setup
cr_dismissed "$(dismissed_by starquake-bot 2026-11-28T11:00:00Z)"
run
want "changes requested, dismissed by the bot" 1 \
  '^hold: a review by @starquake was dismissed by someone else at 2026-11-28T11:00:00Z'

setup
cr_dismissed "$(dismissed_by null 2026-11-28T11:00:00Z)"
run
want "dismissed by a deleted account" 1 '^hold: a review by @starquake was dismissed'

setup
cr_dismissed "$(dismissed_by starquake-bot 2026-11-28T11:00:00Z "" null)"
run
want "dismissed review deleted" 1 '^hold: a review by @starquake was dismissed'

setup
cr_dismissed "$(dismissed_by starquake 2026-11-28T11:00:00Z)"
run
want "dismissed by starquake" 0
want_not "dismissed by starquake" '^hold:'

setup
cr_dismissed "$(dismissed_by starquake-bot 2026-11-28T11:00:00Z stale)"
run
want "approval made stale by a push" 0

setup
cr_dismissed "$(dismissed_by starquake-bot 2026-11-28T11:00:00Z "" someone)"
run
want "someone else's review dismissed" 0

setup
pr "$(both "$(approved_at APPROVED "$head_sha" 2026-11-28T12:00:00Z)" \
  "$(timeline "$(dismissed_by starquake-bot 2026-11-28T11:00:00Z)")")"
run
want "starquake reviewed again after the dismissal" 0

setup
pr "$(both "$(approved_at APPROVED "$head_sha" 2026-11-28T12:00:00Z)" \
  "$(timeline "$(dismissed_by starquake-bot 2026-11-28T11:00:00Z)" "$(dismissed_by starquake-bot 2026-11-28T13:00:00Z)")")"
run
want "dismissed again after the new review" 1 '^hold: a review by @starquake was dismissed by someone else at 2026-11-28T13:00:00Z'

setup
pr '{"timelineItems": {"pageInfo": {"hasPreviousPage": true}, "nodes": []}}'
run
want "too many dismissals to read" 1 "^hold: could not read every dismissed review"

setup
pr '{"timelineItems": null}'
run
want "no timeline" 1 "^hold: could not read every dismissed review"

setup
pr '{"author": {"__typename": "Bot", "login": "dependabot"}}'
run
want dependabot 0 '^verdict: merge$'

for author in '"User", "login": "starquake"' '"User", "login": "someone"' '"Bot", "login": "starquake-bot"' \
  '"User", "login": "dependabot"'; do
  setup
  pr "{\"author\": {\"__typename\": $author}}"
  run
  want "author $author" 1 '^sensitive: opened by ' "^hold: needs @starquake's approval"
done

setup
pr '{"author": null}'
run
want "no author" 1 '^sensitive: opened by '

setup
pr '{"headRepository": {"nameWithOwner": "someone/voidmarch"}}'
run
want fork 1 "^sensitive: its branch is in 'someone/voidmarch'"

setup
pr '{"headRepository": null}'
run
want "deleted fork" 1 "^sensitive: its branch is in ''"

setup
files .github/workflows/ci.yml
run
want "owned directory" 1 '^sensitive: .github/workflows/ci.yml is in CODEOWNERS' \
  "^hold: needs @starquake's approval of $head_sha"

setup
files .github/workflows/ci.yml
pr "$(approved_at APPROVED "$head_sha")"
run
want "approved at head" 0 "^approved: @starquake approved $head_sha" '^verdict: merge$'

setup
files .github/workflows/ci.yml
pr "$(approved_at APPROVED "$old_sha")"
run
want "approved at an older commit" 1 "^hold: needs @starquake's approval"

setup
files .github/workflows/ci.yml
pr "$(approved_at DISMISSED "$head_sha")"
run
want "approval dismissed" 1 "^hold: needs @starquake's approval"

setup
files CLAUDE.md
run
want "anchored file" 1 '^sensitive: CLAUDE.md is in CODEOWNERS'

setup
files frontend/CLAUDE.md
run
want "anchored file elsewhere" 0
want_not "anchored file elsewhere" '^sensitive:'

setup
printf '%s\n' 'CLAUDE.md @starquake' > "$stub/codeowners"
files frontend/CLAUDE.md
run
want "bare name anywhere" 1 '^sensitive: frontend/CLAUDE.md is in CODEOWNERS'

setup
printf '%s\n' 'CLAUDE.md @starquake' > "$stub/codeowners"
files frontend/NOTCLAUDE.md
run
want "bare name is the whole name" 0

setup
printf '%s\n' '/deployments @starquake' > "$stub/codeowners"
files deployments/swag.conf
run
want "anchored name covers what is under it" 1 '^sensitive: deployments/swag.conf is in CODEOWNERS'

setup
printf '%s\n' '/deployments @starquake' > "$stub/codeowners"
files deployments-old.txt
run
want "anchored name is the whole name" 0

owned_here=(.github/workflows/ci.yml .github/CODEOWNERS .GitHub/workflows/x.yml deployments/podman/deploy.sh
  "deployments/my unit.container")
not_owned_here=(deployments-old.txt .claude/skills/merge-pr/SKILL.md .mcp.json CLAUDE.md Makefile
  .golangci.yml Dockerfile frontend/playwright.config.ts tools/go.mod frontend/package.json)
setup
cp "$(dirname "$script")/../../.github/CODEOWNERS" "$stub/codeowners"
files "${owned_here[@]}" "${not_owned_here[@]}"
pr "{\"changedFiles\": $((${#owned_here[@]} + ${#not_owned_here[@]}))}"
run
want "this repository's CODEOWNERS" 1
want_not "this repository's CODEOWNERS" 'CHECK FAILED'
for f in "${owned_here[@]}"; do
  want "this repository's CODEOWNERS owns $f" 1 "^sensitive: $f is in CODEOWNERS"
done
for f in "${not_owned_here[@]}"; do
  want_not "this repository's CODEOWNERS leaves $f" "^sensitive: $f "
done

# What players notice waits for @starquake whatever CODEOWNERS says (#406).
user_facing_here=(frontend/src/main.ts frontend/src/gen/voidmarch/v1/messages_pb.ts
  internal/web/static/js/main.js internal/web/static/js/vendor/phaser.js internal/web/static/wasm/sim.wasm
  internal/web/static/assets/ship.png internal/sim/sim.go internal/simbridge/bridge.go cmd/simwasm/main.go
  internal/game/hub.go internal/world/maps/e2e.json internal/wire/wire.go internal/gen/voidmarch/v1/messages.pb.go
  proto/voidmarch/v1/messages.proto internal/players/players.go internal/config/config.go
  internal/store/migrations/009_x.sql)
not_user_facing_here=(internal/sim/sim_test.go internal/game/export_test.go internal/sim/testdata/golden.json
  frontend/src/sim/zoom.test.ts frontend/e2e/derelict.spec.ts internal/store/store.go internal/web/web.go
  internal/store/queries/players.sql internal/config/config_test.go
  docs/design.md frontend/package-lock.json go.mod)
setup
files "${user_facing_here[@]}" "${not_user_facing_here[@]}"
pr "{\"changedFiles\": $((${#user_facing_here[@]} + ${#not_user_facing_here[@]}))}"
run
want "user-facing paths" 1 "^hold: needs @starquake's approval of $head_sha"
for f in "${user_facing_here[@]}"; do
  want "user-facing: $f" 1 "^sensitive: $f is user-facing"
done
for f in "${not_user_facing_here[@]}"; do
  want_not "not user-facing: $f" "^sensitive: $f "
done

setup
files frontend/e2e/derelict.spec.ts internal/sim/sim_test.go
pr '{"changedFiles": 2}'
run
want "tests only" 0
want_not "tests only" '^sensitive:'

setup
files frontend/src/main.ts
pr "$(approved_at APPROVED "$head_sha")"
run
want "user-facing, approved at head" 0 "^approved: @starquake approved $head_sha" '^verdict: merge$'

setup
files frontend/src/main.ts
pr "$(approved_at APPROVED "$old_sha")"
run
want "user-facing, approved at an older commit" 1 "^hold: needs @starquake's approval of $head_sha"

for line in 'User-facing: yes, the minimap' '**User-facing:** yes' 'user-facing:yes' '- User-facing: yes' \
  '> User-facing: yes' '  User-facing: yes' 'User facing: yes' '_User-facing:_ yes' $'User-facing:\tyes'; do
  setup
  pr "$(printf '%s\n\n## Found in review\n\nReviewed at %s.\n' "$line" "$head_sha" | jq -Rs '{body: .}')"
  run
  want "body line '$line'" 1 '^sensitive: its body says it is user-facing'
done

for line in 'User-facing: no, tests only' 'Not user-facing: yes'; do
  setup
  pr "$(printf '%s\n\n## Found in review\n\nReviewed at %s.\n' "$line" "$head_sha" | jq -Rs '{body: .}')"
  run
  want "body line '$line'" 0
  want_not "body line '$line'" '^sensitive:'
done

setup
printf '%s\n' 'docs/ @starquake' > "$stub/codeowners"
files a/docs/x.md
run
want "bare directory at any depth" 1 '^sensitive: a/docs/x.md is in CODEOWNERS'

setup
printf '%s\n' 'docs/ @starquake' > "$stub/codeowners"
files "my docs/x.md" a/docsy/x.md
pr '{"changedFiles": 2}'
run
want "bare directory is the whole name, with spaces near" 0

for pattern in '*.yml' '/docs/*' 'a/docs/' 'docs/x.md' '/a?b' '/[ab]' '/a\ b' '!x' '/' '/a//b'; do
  setup
  printf '%s @starquake\n' "$pattern" > "$stub/codeowners"
  run
  want "pattern $pattern" 1 "^sensitive: CHECK FAILED: CODEOWNERS pattern"
done

setup
printf '%s\n' '# nothing' '' > "$stub/codeowners"
run
want "no patterns" 1 '^sensitive: CHECK FAILED: CODEOWNERS has no patterns'

setup
echo ERROR > "$stub/codeowners"
run
want "CODEOWNERS read fails" 1 '^sensitive: CHECK FAILED: could not read'

setup
echo ERROR > "$stub/files.json"
run
want "files read fails" 1 "^sensitive: CHECK FAILED: could not read #7's files"

setup
pr '{"changedFiles": 2}'
run
want "files cut short" 1 '^sensitive: CHECK FAILED: read fewer files'

setup
printf '%s\n' '[{"filename": "a.go", "previous_filename": ".github/old.yml"}]' > "$stub/files.json"
run
want "renamed out of an owned path" 1 '^sensitive: .github/old.yml is in CODEOWNERS'

setup
{
  jq -n '[range(100) | {filename: "internal/sim/f\(.).go"}]'
  jq -n '[{filename: "internal/sim/last.go"}, {filename: ".github/workflows/ci.yml"}]'
} > "$stub/files.json"
pr '{"changedFiles": 102}'
run
want "an owned file on the second page" 1 '^sensitive: .github/workflows/ci.yml is in CODEOWNERS'
if ! grep -q -- '--paginate repos/starquake/voidmarch/pulls/7/files' "$stub/calls"; then
  fail "paginated files: not read with --paginate: $(cat "$stub/calls")"
fi

setup
{
  jq -n '[range(100) | {filename: "internal/store/f\(.).go"}]'
  jq -n '[{filename: "internal/store/last.go"}]'
} > "$stub/files.json"
pr '{"changedFiles": 101}'
run
want "two pages, nothing owned" 0

setup
pr '{"reviewDecision": "REVIEW_REQUIRED"}'
run
want "review required" 1 '^sensitive: GitHub says a review is required'

setup
ruleset active false
run
want "ruleset without code owners" 1 "^sensitive: the live ruleset main does not require a code owner's review"

setup
ruleset disabled true
run
want "ruleset not enforced" 1 "^sensitive: the live ruleset main does not require"

setup
ruleset active true
pr "$(approved_at APPROVED "$head_sha")"
ruleset active false
run
want "ruleset loosened, approved" 0 "^approved: "

setup
echo '{"name": "main", "enforcement": "active", "rules": []}' > "$stub/ruleset.json"
run
want "ruleset without a pull request rule" 1 "^sensitive: the live ruleset main does not require"

setup
echo ERROR > "$stub/rulesets.json"
run
want "rulesets read fails" 1 '^sensitive: could not read the live ruleset main'

setup
echo '[{"id": 9, "name": "tags"}]' > "$stub/rulesets.json"
run
want "no ruleset main" 1 '^sensitive: could not read the live ruleset main'

setup
echo '[{"id": 24078077, "name": "main"}, {"id": 5, "name": "main"}]' > "$stub/rulesets.json"
run
want "two rulesets main" 1 '^sensitive: could not read the live ruleset main'

setup
echo ERROR > "$stub/ruleset.json"
run
want "ruleset read fails" 1 '^sensitive: could not read the live ruleset main'

setup
ruleset active true '{"conditions": {"ref_name": {"exclude": [], "include": ["refs/heads/main"]}}}'
run
want "ruleset naming main" 0

for over in '{"conditions": {"ref_name": {"exclude": [], "include": ["refs/heads/release"]}}}' \
  '{"conditions": {"ref_name": {"exclude": ["~DEFAULT_BRANCH"], "include": ["~DEFAULT_BRANCH"]}}}' \
  '{"conditions": {"ref_name": {"exclude": [], "include": []}}}' '{"conditions": null}' '{"target": "tag"}'; do
  setup
  ruleset active true "$over"
  run
  want "ruleset $over" 1 '^sensitive: the live ruleset main does not cover the main branch'
done

for bypass in '"always"' '"pull_requests_only"' 'null'; do
  setup
  ruleset active true "{\"current_user_can_bypass\": $bypass}"
  run
  want "ruleset bypass $bypass" 1 '^sensitive: the live ruleset main lets this account bypass it'
done

# The review covers the head.

setup
run
want "reviewed at the head" 0 "^reviewed: $head_sha covers $head_sha"

setup
pr '{"body": ""}'
run
want "no review" 1 "^hold: no 'Reviewed at <sha>' under Found in review"

setup
pr "$(reviewed_body "$head_sha" "Where to look again")"
run
want "review line in another section" 1 "^hold: no 'Reviewed at <sha>'"

setup
pr "$(printf '## Found in review\n\nReviewed at `%s`.\n' "$head_sha" | jq -Rs '{body: .}')"
run
want "review line in backticks" 0 "^reviewed: "

setup
pr "$(printf '## Found in review\n\nReviewed at %s.\n\nReviewed at %s.\n' "$old_sha" "$head_sha" | jq -Rs '{body: .}')"
run
want "the last review line counts" 0 "^reviewed: $head_sha"

setup
gitrepos
sg checkout -q -b feature
commit a.txt one
commit b.txt two
push_pr
reviewed="$head_sha"
sg checkout -q main
commit m.txt main
sg push -q origin main
sg checkout -q feature
sg rebase -q main
push_pr
pr "$(reviewed_body "$reviewed")"
run
want "rebased onto a newer main" 0 "^reviewed: $reviewed covers $head_sha"

setup
gitrepos
sg checkout -q -b feature
commit a.txt one
push_pr
reviewed="$head_sha"
commit b.txt two
push_pr
pr "$(reviewed_body "$reviewed")"
run
want "new commit after the review" 1 "^hold: $head_sha is not $reviewed or only a rebase of it"

setup
gitrepos
sg checkout -q -b feature
commit a.txt one
push_pr
reviewed="$head_sha"
echo changed > "$seed/a.txt"
sg commit -q -a --amend --no-edit
push_pr
pr "$(reviewed_body "$reviewed")"
run
want "commit changed after the review" 1 "^hold: $head_sha is not $reviewed"

setup
gitrepos
sg checkout -q -b feature
commit a.txt one
push_pr
pr "$(reviewed_body 3333333333333333333333333333333333333333)"
run
want "reviewed commit unknown" 1 "^hold: $head_sha is not 3333333333333333333333333333333333333333"

setup
pr "$(reviewed_body "$old_sha")"
run
want "no checkout to compare in" 1 "^hold: $head_sha is not $old_sha"

# An "evil merge": main merged into the branch, with code added in the merge.
setup
gitrepos
sg checkout -q -b feature
commit a.txt one
push_pr
reviewed="$head_sha"
sg checkout -q main
commit m.txt main
sg push -q origin main
sg checkout -q feature
sg merge -q --no-commit main > /dev/null 2>&1
echo evil > "$seed/evil.txt"
sg add evil.txt
sg commit -q -m "Merge main"
push_pr
pr "$(reviewed_body "$reviewed")"
run
want "merge commit after the review" 1 "^hold: $head_sha is not $reviewed .*a merge commit"

setup
gitrepos
sg checkout -q -b feature
commit a.txt one
sg checkout -q main
commit m.txt main
sg checkout -q feature
sg merge -q --no-edit main > /dev/null 2>&1
push_pr
reviewed="$head_sha"
sg checkout -q main
commit n.txt newer
sg push -q origin main
sg checkout -q feature
sg rebase -q --rebase-merges main
push_pr
pr "$(reviewed_body "$reviewed")"
run
want "merge commit in the reviewed branch" 1 "a merge commit"

setup
gitrepos
sg checkout -q -b feature
push_pr
reviewed="$head_sha"
commit a.txt one
push_pr
pr "$(reviewed_body "$reviewed")"
run
want "reviewed an empty branch" 1 "^hold: $head_sha is not $reviewed .*no commits to compare"

# rebuilt_after_review MUTATE...: main has sim.wasm; a branch reviewed with one
# commit that rebuilds it and adds "run me.sh", then rebased onto a newer main
# with MUTATE run (by eval, after the repositories exist) on that commit;
# points the PR at it.
rebuilt_after_review() {
  gitrepos
  printf '\000\001\002' > "$seed/sim.wasm"
  sg add sim.wasm
  sg commit -q -m "Add the sim"
  sg push -q origin main
  sg checkout -q -b feature
  printf '\001\001\001' > "$seed/sim.wasm"
  echo 'echo hi' > "$seed/run me.sh"
  sg add sim.wasm "run me.sh"
  sg commit -q -m "Rebuild the sim and add a script"
  push_pr
  reviewed="$head_sha"
  sg checkout -q main
  commit m.txt main
  sg push -q origin main
  sg checkout -q feature
  sg rebase -q main
  eval "$*"
  sg commit -q -a --amend --no-edit
  push_pr
  pr "$(reviewed_body "$reviewed")"
}

setup
rebuilt_after_review true
run
want "rebased with a binary and a path with spaces" 0 "^reviewed: $reviewed covers $head_sha"

setup
rebuilt_after_review 'printf "\002\002\002" > "$seed/sim.wasm"'
run
want "binary rebuilt after the review" 1 "^hold: $head_sha is not $reviewed .*tree is not the reviewed work replayed"

setup
rebuilt_after_review 'chmod +x "$seed/run me.sh"'
run
want "mode changed after the review" 1 "^hold: $head_sha is not $reviewed .*tree is not the reviewed work replayed"

setup
rebuilt_after_review 'rm "$seed/run me.sh"; echo "echo hi" > "$seed/run.sh"; sg add -A'
run
want "a file renamed after the review" 1 "^hold: $head_sha is not $reviewed"

# rebased_over_text: main and the branch both change notes.txt, far enough
# apart that the branch's patch stays the same, and the branch rebuilds
# main's sim.wasm; the branch, reviewed, is rebased over main's change.
rebased_over_text() {
  gitrepos
  seq 1 30 > "$seed/notes.txt"
  printf '\000\000\000' > "$seed/sim.wasm"
  sg add notes.txt sim.wasm
  sg commit -q -m "Add notes and the sim"
  sg push -q origin main
  sg checkout -q -b feature
  sed -i.bak 's/^2$/two/' "$seed/notes.txt" && rm "$seed/notes.txt.bak"
  printf '\001\001\001' > "$seed/sim.wasm"
  sg add notes.txt sim.wasm
  sg commit -q -m "Change line 2 and add the sim"
  push_pr
  reviewed="$head_sha"
  sg checkout -q main
  sed -i.bak 's/^28$/twenty-eight/' "$seed/notes.txt" && rm "$seed/notes.txt.bak"
  sg commit -q -a -m "Change line 28"
  sg push -q origin main
  sg checkout -q feature
  sg rebase -q main
}

setup
rebased_over_text
push_pr
pr "$(reviewed_body "$reviewed")"
run
want "rebased over a text file main changed too" 0 "^reviewed: $reviewed covers $head_sha"

setup
rebased_over_text
printf '\002\002\002' > "$seed/sim.wasm"
sg commit -q -a --amend --no-edit
push_pr
pr "$(reviewed_body "$reviewed")"
run
want "rebased over text, binary rebuilt" 1 "^hold: $head_sha is not $reviewed .*tree is not the reviewed work replayed"

# three_blocks FILE: three identical blocks, so a line added after one of them
# makes the same patch, line numbers aside, as after another.
three_blocks() {
  printf 'func a() {\n\tsetup()\n\trun()\n}\n\n' > "$1"
  printf 'func a() {\n\tsetup()\n\trun()\n}\n\n' >> "$1"
  printf 'func a() {\n\tsetup()\n\trun()\n}\n' >> "$1"
}

setup
gitrepos
three_blocks "$seed/auth.go"
sg add auth.go
sg commit -q -m "Add the blocks"
sg push -q origin main
sg checkout -q -b feature
awk 'NR == 2 { print; print "\tcheckAuth()"; next } { print }' "$seed/auth.go" > "$seed/auth.tmp"
mv "$seed/auth.tmp" "$seed/auth.go"
sg commit -q -a -m "Check auth in the first block"
push_pr
reviewed="$head_sha"
three_blocks "$seed/auth.go"
awk 'NR == 7 { print; print "\tcheckAuth()"; next } { print }' "$seed/auth.go" > "$seed/auth.tmp"
mv "$seed/auth.tmp" "$seed/auth.go"
sg commit -q -a --amend --no-edit
push_pr
pr "$(reviewed_body "$reviewed")"
run
want "a line moved to an identical spot" 1 "^hold: $head_sha is not $reviewed .*tree is not the reviewed work replayed"

setup
gitrepos
seq 1 10 > "$seed/notes.txt"
sg add notes.txt
sg commit -q -m "Add notes"
sg push -q origin main
sg checkout -q -b feature
sed -i.bak 's/^5$/five/' "$seed/notes.txt" && rm "$seed/notes.txt.bak"
sg commit -q -a -m "Spell out 5"
push_pr
reviewed="$head_sha"
sg checkout -q main
sed -i.bak 's/^5$/FIVE/' "$seed/notes.txt" && rm "$seed/notes.txt.bak"
sg commit -q -a -m "Shout 5"
sg push -q origin main
sg checkout -q feature
sg rebase -q main > /dev/null 2>&1
sed -i.bak 's/^<<<<<<<.*$//; s/^=======$//; s/^>>>>>>>.*$//; s/^FIVE$//' "$seed/notes.txt" && rm "$seed/notes.txt.bak"
sg add notes.txt
GIT_EDITOR=true sg rebase --continue > /dev/null 2>&1
push_pr
pr "$(reviewed_body "$reviewed")"
run
want "a rebase with a conflict resolved by hand" 1 "^hold: $head_sha is not $reviewed .*doesn't replay cleanly"

# A PR that only players notice may carry @starquake's approval after a test,
# which Claude records as a comment (#490).

# records KIND AUTHOR SHA [KIND AUTHOR SHA...]: the PR's comments, recording
# a test of SHA by AUTHOR each, plus an unrelated one. KIND "approved" is
# @starquake's approval after a test, "chat" the same said in chat (#533),
# "judged" Claude's judgment after its own test (#514).
records() {
  local nodes='[{"author": {"login": "starquake"}, "body": "Looks good."}]' body
  while [[ $# -ge 3 ]]; do
    case "$1" in
      approved) body="Tested and approved by @starquake at $3: \"works!\"" ;;
      chat) body="Tested and approved by @starquake at $3: \"works!\" (in chat)" ;;
      judged) body="Tested and judged by Claude at $3: the outcome is in #514, nothing for @starquake." ;;
    esac
    nodes="$(jq -c --arg a "$2" --arg b "$body" \
      '. + [{author: {__typename: "User", login: $a}, editor: null, body: $b}]' <<< "$nodes")"
    shift 3
  done
  jq -c '{comments: {nodes: .}}' <<< "$nodes"
}

# tested_by AUTHOR SHA [AUTHOR SHA...]: records of @starquake's approval.
tested_by() {
  local args=()
  while [[ $# -ge 2 ]]; do
    args+=(approved "$1" "$2")
    shift 2
  done
  records "${args[@]}"
}

# judged_by AUTHOR SHA [AUTHOR SHA...]: records of Claude's judgment.
judged_by() {
  local args=()
  while [[ $# -ge 2 ]]; do
    args+=(judged "$1" "$2")
    shift 2
  done
  records "${args[@]}"
}

setup
files frontend/src/a.ts
run
want "user-facing, no approval" 1 "^hold: needs @starquake's approval of $head_sha, on GitHub or after a test"

setup
files frontend/src/a.ts
pr "$(tested_by starquake-bot "$head_sha")"
run
want "user-facing, tested at its head" 0 "^tested: @starquake tested $head_sha, which covers $head_sha" '^verdict: merge$'

setup
files frontend/src/a.ts
pr "$(records chat starquake-bot "$head_sha")"
run
want "user-facing, approved in chat" 0 "^tested: @starquake tested $head_sha, which covers $head_sha" '^verdict: merge$'

setup
files frontend/src/a.ts
pr "$(tested_by starquake-bot "$old_sha" starquake-bot "$head_sha")"
run
want "the last test record counts" 0 "^tested: @starquake tested $head_sha"

setup
files frontend/src/a.ts
pr "$(tested_by mallory "$head_sha")"
run
want "a test record by someone else" 1 "on GitHub or after a test"
want_not "a test record by someone else" '^tested:'

setup
files frontend/src/a.ts
pr "$(jq -n --arg s "$head_sha" '{comments: {nodes: [{author: {__typename: "User", login: "starquake-bot"},
  body: "Not this one.\nTested and approved by @starquake at \($s)"}]}}')"
run
want "a test record not at the start of the comment" 1 "on GitHub or after a test"

# A test record of either kind never clears what needs @starquake's review on
# GitHub. by names the kind: tested_by or judged_by.
tested_owner() {
  local name="$1" over="$2"
  setup
  files frontend/src/a.ts
  pr "$(jq -n --argjson t "$("$by" starquake-bot "$head_sha")" --argjson o "$over" '$t + $o')"
  [[ -z "${3:-}" ]] || "$3"
  run
  want "$by, but $name" 1 "^hold: needs @starquake's approval of $head_sha\$"
  want_not "$by, but $name" '^verdict: merge'
  want_not "$by, but $name" '^judged:'
}
codeowners_file() { files frontend/src/a.ts .github/workflows/ci.yml; }
ruleset_off() { ruleset disabled true; }
no_code_owner() { ruleset active false; }
not_main() { ruleset active true '{"conditions": {"ref_name": {"exclude": [], "include": ["refs/heads/other"]}}}'; }
bypass() { ruleset active true '{"current_user_can_bypass": "always"}'; }
files_unread() { echo ERROR > "$stub/files.json"; }
odd_pattern() { printf '%s\n' '*.go @starquake' > "$stub/codeowners"; }
deployments_file() {
  printf '%s\n' '/.github/ @starquake' '/deployments/ @starquake' > "$stub/codeowners"
  files frontend/src/a.ts deployments/podman/deploy.sh
}
for by in tested_by judged_by; do
  tested_owner "in CODEOWNERS" '{"changedFiles": 2}' codeowners_file
  tested_owner "in deployments/" '{"changedFiles": 2}' deployments_file
  tested_owner "from a fork" '{"headRepository": {"nameWithOwner": "mallory/voidmarch"}}'
  tested_owner "opened by someone else" '{"author": {"__typename": "User", "login": "mallory"}}'
  tested_owner "a review required" '{"reviewDecision": "REVIEW_REQUIRED"}'
  tested_owner "the ruleset off" '{}' ruleset_off
  tested_owner "no code owner required" '{}' no_code_owner
  tested_owner "the ruleset not on main" '{}' not_main
  tested_owner "a ruleset this account can bypass" '{}' bypass
  tested_owner "its files can't be read" '{}' files_unread
  tested_owner "a CODEOWNERS pattern the check doesn't know" '{}' odd_pattern
  tested_owner "fewer files read than it changes" '{"changedFiles": 5}'
done
unset by

setup
files frontend/src/a.ts
pr "$(jq -n --argjson t "$(tested_by starquake-bot "$head_sha")" \
  '$t + {author: {__typename: "Bot", login: "dependabot"}}')"
run
want "a Dependabot PR with a test record" 1 "^hold: needs @starquake's approval of $head_sha on GitHub\$"
want_not "a Dependabot PR with a test record" '^tested:'

setup
files frontend/src/a.ts
pr "$(jq -n --arg s "$head_sha" '{comments: {nodes: [{author: {__typename: "User", login: "starquake-bot"},
  editor: {login: "mallory"}, body: "Tested and approved by @starquake at \($s)"}]}}')"
run
want "a test record edited by someone else" 1 "on GitHub or after a test"

setup
files frontend/src/a.ts
pr "$(jq -n --arg s "$head_sha" '{comments: {nodes: [{author: {__typename: "Bot", login: "starquake-bot"},
  body: "Tested and approved by @starquake at \($s)"}]}}')"
run
want "a test record by an app named starquake-bot" 1 "on GitHub or after a test"

setup
pr "$(tested_by starquake-bot "$head_sha")"
run
want "not user-facing, with a test record" 0 "^tested: @starquake tested $head_sha" '^verdict: merge$'

setup
pr "$(jq -n --arg s "$head_sha" '{body: "User-facing: yes\n\n## Found in review\n\nReviewed at \($s).\n"}
  + {comments: {nodes: [{author: {__typename: "User", login: "starquake-bot"}, body: "Tested and approved by @starquake at \($s)"}]}}')"
run
want "says user-facing, tested" 0 "^tested: @starquake tested $head_sha"

setup
files frontend/src/a.ts
pr "$(tested_by starquake-bot "$head_sha")"
echo ERROR > "$stub/rulesets.json"
run
want "tested, but the ruleset can't be read" 1 "^hold: needs @starquake's approval of $head_sha\$"

# A user-facing PR may instead carry Claude's judgment after its own test,
# which never says that @starquake tested it (#514).

setup
files frontend/src/a.ts
pr "$(judged_by starquake-bot "$head_sha")"
run
want "user-facing, judged at its head" 0 "^judged: Claude judged $head_sha, which covers $head_sha" '^verdict: merge$'
want_not "user-facing, judged at its head" '@starquake tested'

setup
pr "$(jq -n --arg s "$head_sha" '{body: "User-facing: yes\n\n## Found in review\n\nReviewed at \($s).\n"}
  + {comments: {nodes: [{author: {__typename: "User", login: "starquake-bot"}, body: "Tested and judged by Claude at `\($s)`: nothing for @starquake."}]}}')"
run
want "says user-facing, judged" 0 "^judged: Claude judged $head_sha" '^verdict: merge$'

setup
files frontend/src/a.ts
pr "$(records approved starquake-bot "$old_sha" judged starquake-bot "$head_sha")"
run
want "a judgment after an approval" 0 "^judged: Claude judged $head_sha"
want_not "a judgment after an approval" '^tested:'

setup
files frontend/src/a.ts
pr "$(records judged starquake-bot "$old_sha" approved starquake-bot "$head_sha")"
run
want "an approval after a judgment" 0 "^tested: @starquake tested $head_sha"
want_not "an approval after a judgment" '^judged:'

setup
files frontend/src/a.ts
pr "$(records approved starquake-bot "$head_sha" judged starquake-bot "$old_sha")"
run
want "a judgment of an older commit, after an approval" 1 "^hold: $head_sha is not $old_sha, which Claude judged, .*run its test again"
want_not "a judgment of an older commit, after an approval" '^verdict: merge'

for who in mallory starquake; do
  setup
  files frontend/src/a.ts
  pr "$(judged_by "$who" "$head_sha")"
  run
  want "a judgment written by $who" 1 "on GitHub or after a test"
  want_not "a judgment written by $who" '^judged:'
done

setup
files frontend/src/a.ts
pr "$(jq -n --arg s "$head_sha" '{comments: {nodes: [{author: {__typename: "User", login: "starquake-bot"},
  body: "Not this one.\nTested and judged by Claude at \($s)"}]}}')"
run
want "a judgment not at the start of the comment" 1 "on GitHub or after a test"

setup
files frontend/src/a.ts
pr "$(jq -n --arg s "$head_sha" '{comments: {nodes: [{author: {__typename: "User", login: "starquake-bot"},
  editor: {login: "mallory"}, body: "Tested and judged by Claude at \($s)"}]}}')"
run
want "a judgment edited by someone else" 1 "on GitHub or after a test"
want_not "a judgment edited by someone else" '^judged:'

setup
files frontend/src/a.ts
pr "$(jq -n --arg s "$head_sha" '{comments: {nodes: [{author: {__typename: "User", login: "starquake-bot"},
  editor: {login: "starquake-bot"}, body: "Tested and judged by Claude at \($s)"}]}}')"
run
want "a judgment edited by the bot" 0 "^judged: Claude judged $head_sha"

setup
files frontend/src/a.ts
pr "$(jq -n --arg s "$head_sha" '{comments: {nodes: [{author: {__typename: "Bot", login: "starquake-bot"},
  body: "Tested and judged by Claude at \($s)"}]}}')"
run
want "a judgment by an app named starquake-bot" 1 "on GitHub or after a test"

setup
files frontend/src/a.ts
pr "$(jq -n --argjson t "$(judged_by starquake-bot "$head_sha")" \
  '$t + {author: {__typename: "Bot", login: "dependabot"}}')"
run
want "a Dependabot PR with a judgment" 1 "^hold: needs @starquake's approval of $head_sha on GitHub\$"
want_not "a Dependabot PR with a judgment" '^judged:'

setup
files frontend/src/a.ts
pr "$(judged_by starquake-bot "$head_sha")"
echo ERROR > "$stub/rulesets.json"
run
want "judged, but the ruleset can't be read" 1 "^hold: needs @starquake's approval of $head_sha\$"

# A record names the full sha: a short one could name another commit.
for kind in approved judged; do
  setup
  files frontend/src/a.ts
  pr "$(records "$kind" starquake-bot "${head_sha:0:7}")"
  run
  want "a $kind record with a short sha" 1 "on GitHub or after a test"
  want_not "a $kind record with a short sha" '^(tested|judged):'
done

# A judgment replaces only @starquake's test, never the separate review (#514).
setup
files frontend/src/a.ts
pr "$(jq -n --argjson t "$(judged_by starquake-bot "$head_sha")" '$t + {body: "## Where to look\n\nNothing.\n"}')"
run
want "judged, but no review recorded" 1 "^hold: no 'Reviewed at <sha>'"
want_not "judged, but no review recorded" '^verdict: merge'

# A judgment counts only on a user-facing PR: on any other it says nothing,
# and an earlier approval still shows.
setup
pr "$(judged_by starquake-bot "$head_sha")"
run
want "not user-facing, with a judgment" 0 '^verdict: merge$'
want_not "not user-facing, with a judgment" '^judged:'

setup
pr "$(records approved starquake-bot "$head_sha" judged starquake-bot "$head_sha")"
run
want "not user-facing, an approval then a judgment" 0 "^tested: @starquake tested $head_sha"
want_not "not user-facing, an approval then a judgment" '^judged:'

# rebased_over_bundle FILE: main and the branch, tested and reviewed, both
# change the bundle; the branch is then rebased over main, with the bundle
# rebuilt, and with FILE changed by hand on the way when given.
rebased_over_bundle() {
  gitrepos
  mkdir -p "$seed/internal/web/static/js" "$seed/frontend/src"
  printf 'one\n' > "$seed/internal/web/static/js/main.js"
  printf 'size 1\n' > "$seed/frontend/src/bootsizes.gen.ts"
  sg add internal frontend
  sg commit -q -m "Add the bundle"
  sg push -q origin main
  sg checkout -q -b feature
  commit frontend/src/a.ts feature
  printf 'one\nfeature\n' > "$seed/internal/web/static/js/main.js"
  printf 'size 2\n' > "$seed/frontend/src/bootsizes.gen.ts"
  sg commit -q -a -m "Rebuild the bundle"
  push_pr
  tested="$head_sha"
  sg checkout -q main
  commit frontend/src/b.ts main
  printf 'one\nmain\n' > "$seed/internal/web/static/js/main.js"
  printf 'size 3\n' > "$seed/frontend/src/bootsizes.gen.ts"
  sg commit -q -a -m "Rebuild the bundle on main"
  sg push -q origin main
  sg checkout -q feature
  sg rebase -q main > /dev/null 2>&1
  printf 'one\nmain\nfeature\n' > "$seed/internal/web/static/js/main.js"
  printf 'size 4\n' > "$seed/frontend/src/bootsizes.gen.ts"
  if [[ $# -ge 1 ]]; then echo "changed by hand" > "$seed/$1"; sg add "$1"; fi
  sg add internal frontend
  GIT_EDITOR=true sg rebase --continue > /dev/null 2>&1
  push_pr
  files frontend/src/a.ts internal/web/static/js/main.js
  pr "$(jq -n --argjson b "$(reviewed_body "$tested")" --argjson c "$("${by:-tested_by}" starquake-bot "$tested")" '$b + $c + {changedFiles: 2}')"
}

setup
rebased_over_bundle
run
want "tested, then rebased with the bundle rebuilt" 0 \
  "^tested: @starquake tested $tested, which covers $head_sha" "^reviewed: $tested covers $head_sha"

setup
rebased_over_bundle frontend/src/a.ts
run
want "tested, then rebased with a source file changed" 1 "^hold: $head_sha is not $tested, which @starquake tested, .*test it again on its preview"

setup
by=judged_by rebased_over_bundle
run
want "judged, then rebased with the bundle rebuilt" 0 \
  "^judged: Claude judged $tested, which covers $head_sha" "^reviewed: $tested covers $head_sha"

setup
by=judged_by rebased_over_bundle frontend/src/a.ts
run
want "judged, then rebased with a source file changed" 1 "^hold: $head_sha is not $tested, which Claude judged, .*run its test again"
want_not "judged, then rebased with a source file changed" '@starquake tested'

# after_test STEP: a branch tested at $tested, then STEP run on it in $seed
# and pushed as the head; main has internal/game/s.go and internal/db/q.go.
after_test() {
  gitrepos
  mkdir -p "$seed/internal/game" "$seed/internal/db" "$seed/frontend/src"
  echo guard > "$seed/internal/game/s.go"
  echo query > "$seed/internal/db/q.go"
  mkdir -p "$seed/internal/web/static/js"
  echo bundle > "$seed/internal/web/static/js/m.js"
  sg add internal
  sg commit -q -m "Add the server"
  sg push -q origin main
  sg checkout -q -b feature
  commit frontend/src/a.ts feature
  push_pr
  tested="$head_sha"
  "$1"
  push_pr
  files frontend/src/a.ts
  pr "$(jq -n --argjson b "$(reviewed_body "$tested")" --argjson c "$("${by:-tested_by}" starquake-bot "$tested")" '$b + $c')"
}
db_changed() { echo "query 2" > "$seed/internal/db/q.go"; sg commit -q -a -m "Regenerate"; }
db_added() { echo "func init() {}" > "$seed/internal/db/extra.go"; sg add internal; sg commit -q -m "Add"; }
renamed() { sg mv internal/game/s.go internal/db/s.go; sg commit -q -m "Move"; }
linked() { rm "$seed/internal/web/static/js/m.js"; ln -s ../../../game/s.go "$seed/internal/web/static/js/m.js"; sg add -A internal; sg commit -q -m "Link"; }
moved_out() { sg mv internal/web/static/js/m.js internal/game/m.go; sg commit -q -m "Move"; }
db_conflict_kept() {
  sg rm -q internal/db/q.go
  sg commit -q -m "Drop the query"
  sg push -q --force origin "HEAD:refs/pull/7/head"
  tested="$(sg rev-parse HEAD)"
  sg checkout -q main
  echo "query 2" > "$seed/internal/db/q.go"
  sg commit -q -a -m "Regenerate the query"
  sg push -q origin main
  sg checkout -q feature
  sg rebase -q main > /dev/null 2>&1
  echo "func init() {}" > "$seed/internal/db/q.go"
  sg add internal/db/q.go
  GIT_EDITOR=true sg rebase --continue > /dev/null 2>&1
}
wasm_added() {
  mkdir -p "$seed/internal/web/static/wasm"
  echo x > "$seed/internal/web/static/wasm/extra.js"
  sg add internal
  sg commit -q -m "Add"
}
deleted_then_kept() {
  sg rm -q internal/game/s.go
  sg commit -q -m "Drop the guard"
  sg push -q --force origin "HEAD:refs/pull/7/head"
  tested="$(sg rev-parse HEAD)"
  sg checkout -q main
  echo "guard 2" > "$seed/internal/game/s.go"
  sg commit -q -a -m "Change the guard"
  sg push -q origin main
  sg checkout -q feature
  sg rebase -q main > /dev/null 2>&1
  sg add internal/game/s.go
  GIT_EDITOR=true sg rebase --continue > /dev/null 2>&1
}

setup
after_test db_changed
run
want "after the test, sqlc code regenerated" 0 "^tested: @starquake tested $tested, which covers $head_sha"

setup
after_test db_added
run
want "after the test, a new file in internal/db" 1 "^hold: $head_sha is not $tested, .*more than generated files"

setup
after_test renamed
run
want "after the test, a source file moved into internal/db" 1 "^hold: $head_sha is not $tested, .*more than generated files"

setup
after_test moved_out
run
want "after the test, a bundle file moved to a source path" 1 "^hold: $head_sha is not $tested, .*more than generated files"

setup
after_test linked
run
want "after the test, a bundle file turned into a link" 1 "^hold: $head_sha is not $tested, .*more than generated files"

setup
after_test db_conflict_kept
run
want "a rebase conflict in internal/db, kept by hand" 1 "^hold: $head_sha is not $tested, .*conflicts in a file that isn't generated"

setup
after_test wasm_added
run
want "after the test, a new file in the wasm folder" 1 "^hold: $head_sha is not $tested, .*more than generated files"

setup
after_test deleted_then_kept
run
want "a rebase conflict in a source file, kept from main" 1 "^hold: $head_sha is not $tested, .*conflicts in a file that isn't generated"

setup
rebased_over_bundle
pr "$(reviewed_body "$tested")"
files frontend/src/a.ts
run
want "rebased with the bundle rebuilt, no test" 1 "^hold: needs @starquake's approval of $head_sha, on GitHub or after a test"

setup
rebased_over_bundle
files a.go
pr "$(reviewed_body "$tested")"
run
want "not user-facing, bundle rebuilt in a rebase" 1 "^hold: $head_sha is not $tested or only a rebase of it .*doesn't replay cleanly"

# Dependabot's PRs need a recorded review like any other: nothing in a
# commit's metadata proves Dependabot made it.

setup
pr '{"author": {"__typename": "Bot", "login": "dependabot"}, "body": "Bumps x from 1 to 2."}'
run
want "dependabot without a review" 1 "^hold: no 'Reviewed at <sha>'"

setup
pr '{"author": {"__typename": "Bot", "login": "dependabot"}}'
run
want "dependabot reviewed at its head" 0 "^reviewed: $head_sha covers $head_sha"
if grep -q '/commits' "$stub/calls"; then
  fail "dependabot: read its commits from the API: $(cat "$stub/calls")"
fi

# A PR waits until its ticket's milestone is the lowest open version (#646).

unreadable="^hold: could not read the milestones of #7's tickets"

setup
pr "$(closes "$(ticket 604 v1.3.0)")"
run
want "a later milestone" 1 '^hold: #604 is for v1.3.0, and v1.2.0 is not released yet$' '^verdict: hold$'

setup
files .github/workflows/ci.yml
pr "$(both "$(approved_at APPROVED "$head_sha")" "$(closes "$(ticket 604 v1.3.0)")")"
run
want "a later milestone, approved" 1 '^approved: ' '^hold: #604 is for v1.3.0' '^verdict: hold$'

setup
files frontend/src/a.ts
pr "$(both "$(judged_by starquake-bot "$head_sha")" "$(closes "$(ticket 604 v1.3.0)")")"
run
want "a later milestone, judged" 1 '^judged: ' '^hold: #604 is for v1.3.0' '^verdict: hold$'

setup
pr "$(both '{"labels": {"nodes": [{"name": "hold"}]}}' "$(closes "$(ticket 604 v1.3.0)")")"
run
want "a later milestone and the hold label" 1 '^hold: #7 is labeled hold' '^hold: #604 is for v1.3.0'

setup
pr "$(both '{"labels": {"nodes": [{"name": "hold"}]}}' "$(closes "$(ticket 604 v1.2.0)")")"
run
want "the current milestone and the hold label" 1 '^hold: #7 is labeled hold'

setup
pr "$(closes "$(ticket 604 v1.2.0)")"
run
want "the current milestone" 0 '^verdict: merge$'
want_not "the current milestone" '^hold:'

setup
pr "$(closes "$(ticket 604 v1.1.0 null CLOSED)")"
run
want "an earlier milestone, closed" 0 '^verdict: merge$'

setup
pr "$(closes "$(ticket 604 v1.3.0 null CLOSED)")"
run
want "a later milestone, closed before the current one" 1 '^hold: #604 is for v1.3.0, and v1.2.0 is not'

setup
pr "$(closes "$(ticket 604)")"
run
want "no milestone" 0 '^verdict: merge$'

setup
pr '{"closingIssuesReferences": {"totalCount": 0, "nodes": []}}'
run
want "no ticket" 0 '^verdict: merge$'

for versions in 'v1.10.0 v1.9.0' 'v10.0.0 v9.9.9' 'v1.2.10 v1.2.9'; do
  read -r later earlier <<< "$versions"
  setup
  pr "$(closes "$(ticket 604 "$later")")"
  open_milestones "$later" "$earlier"
  run
  want "$later waits for $earlier" 1 "^hold: #604 is for $later, and $earlier is not released yet\$"
  setup
  pr "$(closes "$(ticket 604 "$earlier")")"
  open_milestones "$later" "$earlier"
  run
  want "$earlier before $later" 0 '^verdict: merge$'
done

for title in "Companions out" v9.9 v9.9.9-rc.1 "v9.9.9 (moved)" 9.9.9; do
  setup
  pr "$(closes "$(ticket 604 "$title")")"
  run
  want "a milestone named '$title' counts as none" 0 '^verdict: merge$'
done

setup
pr "$(closes "$(ticket 604 v1.2.0)")"
open_milestones "Companions out" v1.2.0-rc.1 v0.9 v1.2.0 v1.3.0
run
want "open milestones that are not versions" 0 '^verdict: merge$'

setup
pr "$(closes "$(ticket 604 v1.2.0 null CLOSED)")"
open_milestones
run
want "no open milestone, the ticket's is released" 0 '^verdict: merge$'

setup
pr '{}'
open_milestones
run
want "no open milestone, no milestone on the ticket" 0 '^verdict: merge$'

setup
pr "$(closes "$(ticket 604 v1.2.0)")"
open_milestones
run
want "the ticket's open milestone is not in the list" 1 "$unreadable"

setup
pr "$(closes "$(ticket 604 v1.1.0)")"
run
want "the ticket's open milestone is older than the list" 1 "$unreadable"

setup
pr "$(closes "$(ticket 700 "" "$(ticket 604 v1.3.0)")")"
run
want "the parent's later milestone" 1 "^hold: #700's parent #604 is for v1.3.0, and v1.2.0 is not released yet\$"

setup
pr "$(closes "$(ticket 700 "Companions out" "$(ticket 604 v1.3.0)")")"
run
want "the parent's, when the ticket's is not a version" 1 "^hold: #700's parent #604 is for v1.3.0"

setup
pr "$(closes "$(ticket 700 "" "$(ticket 604 v1.2.0)")")"
run
want "the parent's current milestone" 0 '^verdict: merge$'

setup
pr "$(closes "$(ticket 700 v1.2.0 "$(ticket 604 v1.3.0)")")"
run
want "the ticket's own milestone wins over its parent's" 0 '^verdict: merge$'

setup
pr "$(closes "$(ticket 700 "" "$(ticket 604)")")"
run
want "no milestone on the ticket or its parent" 0 '^verdict: merge$'

setup
pr "$(closes "$(ticket 700 "" "$(ticket 604 "" '{"number": 600}')")")"
run
want "a parent of a parent" 1 '^hold: #700 and its parent #604 have no version milestone, and #604 has a parent too'

setup
pr "$(closes "$(ticket 700 "" "$(ticket 604 v1.2.0 '{"number": 600}')")")"
run
want "a parent of a parent that isn't needed" 0 '^verdict: merge$'

setup
pr "$(closes "$(ticket 604 v1.2.0)" "$(ticket 605 v2.0.0)" "$(ticket 606 v1.3.0)" "$(ticket 607)")"
run
want "the latest of several tickets" 1 '^hold: #605 is for v2.0.0, and v1.2.0 is not released yet$'

elsewhere="$(ticket 9 v1.2.0 | jq '.repository.nameWithOwner = "someone/else"')"
setup
pr "$(closes "$elsewhere")"
run
want "a ticket in another repository" 1 '^hold: #9 is in someone/else, '

setup
pr "$(closes "$(ticket 700 "" "$elsewhere")")"
run
want "a parent in another repository" 1 '^hold: #9 is in someone/else, '

# Every odd answer about the milestones holds the PR.
while IFS= read -r edit; do
  setup
  pr "$(closes "$(ticket 604 v1.2.0)" "$(ticket 700 "" "$(ticket 605)")")"
  run
  want "before: $edit" 0 '^verdict: merge$'
  edit_pr "$edit"
  run
  want "odd read: $edit" 1 "$unreadable" '^verdict: hold$'
done << 'EDITS'
del(.data.repository.milestones)
.data.repository.milestones = null
.data.repository.milestones.nodes = null
.data.repository.milestones.nodes[0] = null
.data.repository.milestones.nodes[0].title = null
.data.repository.milestones.totalCount = 101
.data.repository.milestones.totalCount = null
.data.repository.milestones = {totalCount: 0, nodes: null}
.data.repository.milestones = {totalCount: 0, nodes: []}
del(.data.repository.pullRequest.closingIssuesReferences)
.data.repository.pullRequest.closingIssuesReferences = null
.data.repository.pullRequest.closingIssuesReferences.nodes = null
.data.repository.pullRequest.closingIssuesReferences = {totalCount: 0, nodes: null}
.data.repository.pullRequest.closingIssuesReferences.totalCount = 101
.data.repository.pullRequest.closingIssuesReferences.nodes[1] = null
del(.data.repository.pullRequest.closingIssuesReferences.nodes[1].milestone)
del(.data.repository.pullRequest.closingIssuesReferences.nodes[1].parent)
del(.data.repository.pullRequest.closingIssuesReferences.nodes[1].parent.milestone)
del(.data.repository.pullRequest.closingIssuesReferences.nodes[1].parent.parent)
.data.repository.pullRequest.closingIssuesReferences.nodes[0].milestone.title = null
.data.repository.pullRequest.closingIssuesReferences.nodes[0].milestone.state = null
EDITS

setup
edit_pr '.errors = [{message: "Something went wrong"}]'
run
want "an answer with errors" 1 '^hold: could not read #7' '^verdict: hold$'

if [[ "$failed" -ne 0 ]]; then
  exit 1
fi
echo "merge-gate_test.sh: ok"
