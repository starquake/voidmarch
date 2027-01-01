#!/usr/bin/env bash
# merge-gate.sh PR: merge-pr's Step 1. It reads the pull request once, prints
# the head commit it checked, why the PR needs @starquake's approval (a path
# in CODEOWNERS, or a change players notice), what holds it (also that its
# ticket is for a later release, #646), and a verdict. A read that fails, or a
# CODEOWNERS line it can't parse, counts against the merge. A PR that only
# players notice may instead carry @starquake's approval after a test, which
# Claude records on it (#490), or Claude's judgment after its own test, which
# left nothing for @starquake (#514).
#
# It reads from its environment:
#   GH_REPO  the repository; starquake/voidmarch unless set
#
# Exit status: 0 for "verdict: merge", 1 for "verdict: hold", 2 for bad usage.
set -uo pipefail

repo="${GH_REPO:-starquake/voidmarch}"
if [[ $# -ne 1 || ! "$1" =~ ^[0-9]+$ ]]; then
  echo "usage: merge-gate.sh PR" >&2
  exit 2
fi
pr="$1"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

is_sensitive=0
needs_owner=0
is_held=0
sensitive() {
  echo "sensitive: $*"
  is_sensitive=1
}
# owner: sensitive in a way only @starquake's review on GitHub clears.
owner() {
  sensitive "$@"
  needs_owner=1
}
hold() {
  echo "hold: $*"
  is_held=1
}
verdict() {
  if [[ "$is_held" -eq 1 ]]; then
    echo "verdict: hold"
    exit 1
  fi
  echo "verdict: merge"
  exit 0
}

# One read, so the head, the reviews, the labels and the milestones belong
# together.
query='query($owner: String!, $name: String!, $n: Int!) {
  repository(owner: $owner, name: $name) { pullRequest(number: $n) {
    closingIssuesReferences(first: 100) { totalCount nodes { ...ticket
      parent { ...ticket parent { number } } } }
    state headRefOid baseRefName changedFiles reviewDecision body
    author { __typename login }
    headRepository { nameWithOwner }
    labels(first: 100) { nodes { name } }
    comments(last: 100) { nodes { author { __typename login } editor { login } body } }
    reviews(author: "starquake", states: [APPROVED, CHANGES_REQUESTED, DISMISSED], last: 1) {
      nodes { state submittedAt commit { oid } } }
    timelineItems(itemTypes: [REVIEW_DISMISSED_EVENT], last: 100) {
      pageInfo { hasPreviousPage }
      nodes { ... on ReviewDismissedEvent {
        createdAt actor { login } pullRequestCommit { id } review { author { login } } } } }
  }
  milestones(states: OPEN, first: 100) { totalCount nodes { title } } } }
  fragment ticket on Issue { number repository { nameWithOwner } milestone { title state } }'
if ! gh api graphql -f query="$query" -f owner="${repo%%/*}" -f name="${repo#*/}" -F n="$pr" \
  > "$tmp/pr.json" 2> /dev/null ||
  ! jq -e 'select((.errors // []) == []) | .data.repository.pullRequest.headRefOid | strings' \
    "$tmp/pr.json" > /dev/null 2>&1; then
  hold "could not read #$pr"
  verdict
fi
# field [JQ_OPTION...] FILTER: FILTER applied to the pull request.
field() {
  jq -r "${@:1:$#-1}" ".data.repository.pullRequest | ${*: -1}" "$tmp/pr.json"
}
head="$(field .headRefOid)"
echo "head: $head"
[[ "$(field .state)" == OPEN ]] || hold "#$pr is $(field .state)"
# The ruleset, and CODEOWNERS as GitHub reads it, protect main only.
[[ "$(field .baseRefName)" == main ]] || hold "#$pr merges into '$(field .baseRefName)', not main"
[[ "$(field 'any(.labels.nodes[]; .name == "hold")')" == false ]] || hold "#$pr is labeled hold"

# A PR waits until its ticket's milestone is the lowest open version (#646). A
# ticket in no version milestone takes its parent's; a name that isn't vX.Y.Z
# counts as no milestone. Prints what holds the PR; an odd answer is an error.
milestone_holds='
  def every: if .totalCount == (.nodes | length) then .nodes[] else error("not every node") end;
  def get(key): if has(key) then .[key] else error("no \(key)") end;
  def version: [capture("\\Av(?<x>[0-9]+)\\.(?<y>[0-9]+)\\.(?<z>[0-9]+)\\z") | (.x, .y, .z) | tonumber];
  def elsewhere: (.repository.nameWithOwner // error("no repository")) as $r
    | select($r != $repo)
    | {hold: "#\(.number) is in \($r), and its milestone says nothing about a release here"};
  def planned($who): get("milestone") | select(. != null)
    | {who: $who, title, state, v: (.title | version)} | select(.v != []);
  def from_parent: "#\(.number)" as $me | get("parent") | select(. != null)
    | "#\(.number)" as $parent
    | first(elsewhere, planned("\($me)\u0027s parent \($parent)"),
        (get("parent") | select(. != null)
          | {hold: "\($me) and its parent \($parent) have no version milestone, and \($parent) has a parent too"}));
  .data.repository
  | [.milestones | every | {title, v: (.title | version)} | select(.v != [])] as $open
  | [.pullRequest.closingIssuesReferences | every
      | first(elsewhere, planned("#\(.number)"), from_parent)] as $tickets
  | ($open | min_by(.v)) as $current
  | ($tickets | map(select(.v)) | max_by(.v)) as $last
  | ($tickets[] | .hold // empty),
    if $last == null then empty
    elif $current != null and $last.v > $current.v then
      "\($last.who) is for \($last.title), and \($current.title) is not released yet"
    elif $last.state == "CLOSED" or ($last.state == "OPEN" and any($open[]; .v == $last.v)) then empty
    else error("the milestones do not agree") end'
if jq -r --arg repo "$repo" "$milestone_holds" "$tmp/pr.json" > "$tmp/milestones" 2> /dev/null; then
  while IFS= read -r line; do
    hold "$line"
  done < "$tmp/milestones"
else
  hold "could not read the milestones of #$pr's tickets"
fi
[[ "$(field '.reviews.nodes[0].state // ""')" != CHANGES_REQUESTED ]] || hold "@starquake requested changes"
# Anyone with write access can dismiss a review. A push dismissing a stale
# approval names its commit; only @starquake's own review afterwards clears
# a dismissal by hand.
dismissed="$(field '[.timelineItems.nodes[] | select((.review == null or .review.author.login == "starquake")
  and .pullRequestCommit == null and .actor.login != "starquake") | .createdAt] | max // ""')"
if [[ "$(field .timelineItems.pageInfo.hasPreviousPage)" != false ]]; then
  hold "could not read every dismissed review on #$pr"
elif [[ -n "$dismissed" && ! "$(field '.reviews.nodes[0].submittedAt // ""')" > "$dismissed" ]]; then
  hold "a review by @starquake was dismissed by someone else at $dismissed"
fi

# The repository is public: anyone can open a PR and write its body.
author="$(field '.author.__typename + "/" + .author.login')"
head_repo="$(field '.headRepository.nameWithOwner // ""')"
if [[ "$head_repo" != "$repo" ]]; then
  owner "its branch is in '$head_repo', not $repo"
elif [[ "$author" != User/starquake-bot && "$author" != Bot/dependabot ]]; then
  owner "opened by ${author#*/}, not by starquake-bot or Dependabot"
fi

# CODEOWNERS knows more forms than these; anything else fails the check, so the
# PR counts as sensitive. "/x" is matched as GitHub does: x itself or under x/.
# A bare "x" or "x/" matches x at any depth, as a file or a directory, and case
# never matters: both match more than GitHub, never less.
anchored=()
bare=()
codeowners_ok=1
check_failed() {
  owner "CHECK FAILED: $*"
  codeowners_ok=0
}
parse_codeowners() {
  local line p
  while IFS= read -r line || [[ -n "$line" ]]; do
    line="${line%$'\r'}"
    p=""
    read -r p _ <<< "$line" || true
    [[ -z "$p" || "$p" == \#* ]] && continue
    case "$p" in
      *[\*\?\[\\!]* | / | *//*) check_failed "CODEOWNERS pattern '$p' is of a form this check doesn't know" ;;
      /*) anchored+=("${p#/}") ;;
      */) if [[ "${p%/}" == */* ]]; then
        check_failed "CODEOWNERS pattern '$p' is of a form this check doesn't know"
      else
        bare+=("${p%/}")
      fi ;;
      */*) check_failed "CODEOWNERS pattern '$p' is of a form this check doesn't know" ;;
      *) bare+=("$p") ;;
    esac
  done < "$1"
  if [[ ${#anchored[@]} -eq 0 && ${#bare[@]} -eq 0 ]]; then
    check_failed "CODEOWNERS has no patterns"
  fi
}
owned() {
  local p found=1
  shopt -s nocasematch
  for p in ${anchored[@]+"${anchored[@]}"}; do
    case "$p" in
      */) [[ "$1" == "$p"* ]] && found=0 ;;
      *) [[ "$1" == "$p" || "$1" == "$p"/* ]] && found=0 ;;
    esac
  done
  for p in ${bare[@]+"${bare[@]}"}; do
    [[ "$1" == "$p" || "$1" == */"$p" || "$1" == "$p"/* || "$1" == */"$p"/* ]] && found=0
  done
  shopt -u nocasematch
  return "$found"
}

# What players see or feel waits for @starquake too (#406). A runtime npm
# dependency changes the committed bundle, so the bundle's path catches it.
user_facing() {
  case "$1" in
    *_test.go | *.test.ts | */testdata/*) return 1 ;;
    frontend/src/* | internal/web/static/* | internal/sim/* | internal/simbridge/* | cmd/simwasm/* | \
      internal/game/* | internal/world/* | internal/wire/* | internal/gen/* | proto/* | \
      internal/players/* | internal/config/* | internal/store/migrations/*) return 0 ;;
  esac
  return 1
}
# The body is read whole first: a grep -q that stops early would kill tr.
body="$(field .body | tr -d '\r')"
if grep -Eiq '^[[:space:]>*_-]*user[- ]facing[*_]*:[*_[:space:]]*yes' <<< "$body"; then
  sensitive "its body says it is user-facing"
fi

base="$(field .baseRefName)"
if ! gh api -H "Accept: application/vnd.github.raw+json" \
  "repos/$repo/contents/.github/CODEOWNERS?ref=$base" > "$tmp/codeowners" 2> /dev/null; then
  check_failed "could not read $base's .github/CODEOWNERS"
else
  parse_codeowners "$tmp/codeowners"
fi
if [[ "$codeowners_ok" -eq 1 ]]; then
  if ! gh api --paginate "repos/$repo/pulls/$pr/files?per_page=100" > "$tmp/files.json" 2> /dev/null ||
    ! jq -r '.[] | .filename, (.previous_filename // empty)' "$tmp/files.json" > "$tmp/files" 2> /dev/null; then
    check_failed "could not read #$pr's files"
  elif [[ "$(jq -s 'map(length) | add // 0' "$tmp/files.json")" != "$(field .changedFiles)" ]]; then
    # The files endpoint stops at 3000.
    check_failed "read fewer files than #$pr changes"
  else
    while IFS= read -r f; do
      if owned "$f"; then owner "$f is in CODEOWNERS"; fi
      if user_facing "$f"; then sensitive "$f is user-facing"; fi
    done < "$tmp/files"
  fi
fi
[[ "$(field '.reviewDecision // ""')" == REVIEW_REQUIRED ]] && owner "GitHub says a review is required"

# Until the live ruleset requires a code owner, nothing makes GitHub stop a
# sensitive PR that this check missed.
ruleset_id="$(gh api "repos/$repo/rulesets" 2> /dev/null |
  jq -r '[.[] | select(.name == "main")] | if length == 1 then .[0].id else empty end' 2> /dev/null)"
if [[ ! "$ruleset_id" =~ ^[0-9]+$ ]] ||
  ! gh api "repos/$repo/rulesets/$ruleset_id" > "$tmp/ruleset.json" 2> /dev/null; then
  owner "could not read the live ruleset main"
elif [[ "$(jq -r '.enforcement == "active" and
  any(.rules[]; .type == "pull_request" and .parameters.require_code_owner_review == true)' \
  "$tmp/ruleset.json" 2> /dev/null)" != true ]]; then
  owner "the live ruleset main does not require a code owner's review"
elif [[ "$(jq -r '.target == "branch" and
  any(.conditions.ref_name.include[]?; . == "~DEFAULT_BRANCH" or . == "refs/heads/main") and
  ((.conditions.ref_name.exclude // []) | length == 0)' "$tmp/ruleset.json" 2> /dev/null)" != true ]]; then
  owner "the live ruleset main does not cover the main branch"
elif [[ "$(jq -r '.current_user_can_bypass' "$tmp/ruleset.json" 2> /dev/null)" != never ]]; then
  owner "the live ruleset main lets this account bypass it"
fi

# generated STATUS PATH: whether a change of git diff STATUS (A, M or D, or C
# for a conflict) to PATH is build output that CI checks against its sources,
# so a rebase may rebuild it. make js-check, proto-check and wasm-check compare
# whole folders or named files; sqlc diff sees only the files it writes, so
# there only a change to a file counts: not a new or deleted one, nor a
# conflict, which may keep a file sqlc no longer writes.
generated() {
  [[ "$1" == [AMDC] ]] || return 1
  case "$2" in
    internal/web/static/js/* | internal/gen/* | frontend/src/gen/* | \
      internal/web/static/wasm/sim.wasm | internal/web/static/wasm/wasm_exec.js | \
      frontend/src/bootsizes.gen.ts | frontend/src/sim/rules.gen.ts) return 0 ;;
    internal/db/*) [[ "$1" == M ]] ;;
    *) return 1 ;;
  esac
}

# A squash merge lands only the final tree, so the review covers the head when
# the reviewed work, replayed on the head's base, gives the head's tree. With
# LOOSE 1, the trees may also differ in generated files, and the replay may
# conflict there. Sets $why when it doesn't cover the head.
covers_head() {
  local reviewed="$1" loose="${2:-0}" old_base new_base out rc tree f
  why=""
  [[ "$reviewed" == "$head" ]] && return 0
  why="could not fetch or compare the commits"
  git fetch --quiet origin "+refs/heads/$base:refs/remotes/origin/$base" "refs/pull/$pr/head" 2> /dev/null ||
    return 1
  git cat-file -e "$reviewed^{commit}" 2> /dev/null ||
    git fetch --quiet origin "$reviewed" 2> /dev/null || return 1
  old_base="$(git merge-base "origin/$base" "$reviewed" 2> /dev/null)" || return 1
  new_base="$(git merge-base "origin/$base" "$head" 2> /dev/null)" || return 1
  # The tree check below would see a merge's code too; this is caution, since a
  # linear branch is easier to review.
  if [[ -n "$(git rev-list --merges "$old_base..$reviewed" 2> /dev/null)$(git rev-list --merges "$new_base..$head" 2> /dev/null)" ]]; then
    why="a merge commit on the branch"
    return 1
  fi
  why="no commits to compare"
  [[ -n "$(git rev-list "$old_base..$reviewed" 2> /dev/null)" ]] || return 1
  why="the reviewed work doesn't replay cleanly on the new base"
  # With --name-only, the tree comes first, then each conflicted path, then a
  # blank line and messages.
  out="$(git merge-tree --write-tree --name-only --merge-base="$old_base" "$new_base" "$reviewed" 2> /dev/null)"
  rc=$?
  [[ "$rc" -eq 0 || ( "$rc" -eq 1 && "$loose" -eq 1 ) ]] || return 1
  tree="${out%%$'\n'*}"
  if [[ "$rc" -eq 1 ]]; then
    why="the replay conflicts in a file that isn't generated"
    while IFS= read -r f; do
      [[ -z "$f" ]] && break
      generated C "$f" || return 1
    done < <(tail -n +2 <<< "$out")
  fi
  why="the head's tree is not the reviewed work replayed on its base"
  [[ "$tree" == "$(git rev-parse "$head^{tree}" 2> /dev/null)" ]] && return 0
  [[ "$loose" -eq 1 ]] || return 1
  why="the head changes more than generated files beyond the work replayed on its base"
  out="$(git diff --no-renames --name-status "$tree" "$head^{tree}" 2> /dev/null)" || return 1
  while IFS=$'\t' read -r s f; do
    [[ -z "$s" ]] || generated "$s" "$f" || return 1
  done <<< "$out"
}

# A PR that needs @starquake: their review on GitHub, of the head. One that
# only players notice may carry their approval after a test instead, which
# Claude records as a comment, or Claude's judgment after its own test (#514);
# either covers a rebase that rebuilt only generated files (#490).
# A PR that isn't sensitive gets the approval's line too, for merge-pr: a
# ticket's test plan, which this script can't read, makes it wait for one.
approved=0
if [[ "$(field '.reviews.nodes[0].state // ""')" == APPROVED &&
  "$(field '.reviews.nodes[0].commit.oid // ""')" == "$head" ]]; then
  echo "approved: @starquake approved $head"
  approved=1
fi
# Only the bot's own comment counts, unedited or edited by the bot alone, and
# the last one wins. A judgment counts only where it alone could clear the
# PR: one that only players notice.
judgeable=0
[[ "$is_sensitive" -eq 1 && "$needs_owner" -eq 0 ]] && judgeable=1
record="$(field --argjson judged "$judgeable" '[(.comments.nodes // [])[]
  | select(.author.__typename == "User" and .author.login == "starquake-bot"
    and (.editor == null or .editor.login == "starquake-bot")) | .body
  | capture("^Tested and (?<kind>approved by @starquake|judged by Claude) at `?(?<sha>[0-9a-f]{40})")
  | select(.kind != "judged by Claude" or $judged == 1)
  | (if .kind == "judged by Claude" then "judged" else "approved" end) + " " + .sha] | last // ""')"
tested="${record#* }"
if [[ "${record%% *}" == judged ]]; then
  test_line="judged: Claude judged $tested"
  test_who="Claude judged"
  test_again="run its test again"
else
  test_line="tested: @starquake tested $tested"
  test_who="@starquake tested"
  test_again="test it again on its preview"
fi
loose=0
test_why=""
# Dependabot's PRs have no card and no preview (merge-pr).
[[ "$author" == Bot/dependabot ]] && tested=""
if [[ -n "$tested" ]]; then
  if covers_head "$tested" 1; then
    echo "$test_line, which covers $head"
    loose=1
  else
    test_why="$why"
  fi
fi
if [[ "$is_sensitive" -eq 1 ]]; then
  [[ "$approved" -eq 1 ]] && verdict
  if [[ "$needs_owner" -eq 1 ]]; then
    hold "needs @starquake's approval of $head"
  elif [[ "$author" == Bot/dependabot ]]; then
    hold "needs @starquake's approval of $head on GitHub"
  elif [[ -z "$tested" ]]; then
    hold "needs @starquake's approval of $head, on GitHub or after a test, or Claude's judgment after its own test"
  elif [[ "$loose" -eq 0 ]]; then
    hold "$head is not $tested, which $test_who, or a rebase of it ($test_why): $test_again"
  fi
  [[ "$is_held" -eq 1 ]] && verdict
fi

# Every PR that isn't sensitive needs a recorded review, Dependabot's too: a
# writer can make a commit that names dependabot[bot] as author.
reviewed="$(field .body | tr -d '\r' |
  awk '/^## / { found = ($0 ~ /^## Found in review/) } found' |
  grep -oE 'Reviewed at `?[0-9a-f]{40}' | tail -n 1 | grep -oE '[0-9a-f]{40}')"
if [[ -z "$reviewed" ]]; then
  hold "no 'Reviewed at <sha>' under Found in review: have a separate agent review it"
elif covers_head "$reviewed" "$loose"; then
  echo "reviewed: $reviewed covers $head"
else
  hold "$head is not $reviewed or only a rebase of it ($why): have the new work reviewed"
fi
verdict
