#!/usr/bin/env bash
# board.sh — the ticket state baton, on the GitHub Project's Status field.
#
# State lives in the Status field of the "Voidmarch" user Project,
# so the maintainer can drag a card (web or mobile) and Claude can set the same
# value from the CLI — one source of truth either way. A merge's approval is a
# PR REVIEW and is not managed here.
#
# The opaque node ids below are why this file exists: they belong in one place
# rather than copy-pasted into every skill. Ported from zx-sidekick.
#
#   ./board.sh state <issue> "<Status>"   set an issue's state
#   ./board.sh get   <issue>              print an issue's state
#   ./board.sh list  "<Status>"           list issue numbers in that state
#   ./board.sh states                     print the valid state names
#   ./board.sh waiting [--keys] [NOW]     list what waits for @starquake (#613)
#
# `waiting` prints one line per item: TEST, REVIEW, ANSWER or START, or
# "NOTHING waits for @starquake." With --keys, each line starts with a key and
# a tab, for board-sent.sh. A failed read prints an error and no list.
# Requires the `project` scope on the gh token.
set -euo pipefail

# The board is a USER project (github.com/users/starquake/projects/6), so every
# project query goes through `user(login:…)`, never `organization(login:…)`.
PROJECT_NUMBER=6
PROJECT_OWNER=starquake
PROJECT_ID="PVT_kwHOAA_wQM4Bk29o"
STATUS_FIELD_ID="PVTSSF_lAHOAA_wQM4Bk29ozhjl94E"

# The repository the issues live in.
REPO_OWNER=starquake
REPO_NAME=voidmarch

# Where `state` records its own writes for the board monitor to ignore
# (work-the-board). Transient by design — losing it costs one spurious
# notification, never a missed maintainer move.
SELF_SET_FILE="${BOARD_SELF_SET_FILE:-${TMPDIR:-/tmp}/voidmarch-board-selfset}"

# Status name -> single-select option id, looked up LIVE by name.
#
# Reordering a single-select's options REPLACES every option, minting new ids
# and clearing every item's value. Names are the stable handle; ids are not,
# so they are never hardcoded here.
option_id() {
  local id
  id=$(gh api graphql -f query="{ user(login:\"$PROJECT_OWNER\"){ projectV2(number: $PROJECT_NUMBER){
        field(name:\"Status\"){ ... on ProjectV2SingleSelectField { options{ id name } } } } } }" \
      --jq ".data.user.projectV2.field.options[] | select(.name==\"$1\") | .id" 2>/dev/null)
  if [ -z "$id" ]; then
    echo "unknown state: $1" >&2
    echo "valid: $(gh api graphql -f query="{ user(login:\"$PROJECT_OWNER\"){ projectV2(number: $PROJECT_NUMBER){
          field(name:\"Status\"){ ... on ProjectV2SingleSelectField { options{ name } } } } } }" \
        --jq '[.data.user.projectV2.field.options[].name] | join(", ")')" >&2
    return 1
  fi
  printf '%s' "$id"
}

# Item id for an issue number, adding the issue to the project if it is missing
# (a hand-filed issue may never have been added).
#
# Asks the ISSUE for its project items rather than listing the whole board:
# `gh project item-list` is by far the most expensive GraphQL query here.
# Project numbers are per owner, so the match checks the owner as well.
item_id() {
  local issue="$1" id
  id=$(gh api graphql -f query="{ repository(owner:\"$REPO_OWNER\", name:\"$REPO_NAME\"){
        issue(number: $issue){ projectItems(first:10){ nodes{ id project{ id } } } } } }" \
      --jq ".data.repository.issue.projectItems.nodes[] | select(.project.id==\"$PROJECT_ID\") | .id" 2>/dev/null | head -1)
  if [ -z "$id" ]; then
    id=$(gh project item-add "$PROJECT_NUMBER" --owner "$PROJECT_OWNER" \
          --url "https://github.com/$REPO_OWNER/$REPO_NAME/issues/$issue" \
          --format json --jq .id)
  fi
  printf '%s' "$id"
}

# The jq that turns the board, the open pull requests and questions.sh's lines
# into what waits for @starquake. A key is KIND:NUMBER:HEAD:LATEST, so a new
# commit or a new comment (or review) makes an item new again; a question's
# key is its comment's address.
# shellcheck disable=SC2016 # jq's variables, not the shell's
WAITING_JQ='
def sha7: .[0:7];
def out($key; $text): if $keys then $key + "\t" + $text else $text end;
def card_text($kind): "\($kind) #\(.n) \(.title)";
def record:
  [(.comments.nodes // [])[]
    | select(.author.__typename == "User" and .author.login == "starquake-bot"
        and (.editor == null or .editor.login == "starquake-bot"))
    | (.body | split("\n")[0]) as $first
    | .body | capture("^Tested and (?<kind>approved by @starquake|judged by Claude) at `?(?<sha>[0-9a-f]{40})")
    | . + {chat: ($first | test(" \\(in chat\\)\\s*$"))}] | last;
def record_at:
  [(.comments.nodes // [])[]
    | select(.author.__typename == "User" and .author.login == "starquake-bot"
        and (.editor == null or .editor.login == "starquake-bot"))
    | select(.body | test("^Tested and (approved by @starquake|judged by Claude) at `?[0-9a-f]{40}"))
    | .createdAt] | last;
def approval:
  .headRefOid as $head | (.reviews.nodes[0] // null) as $r | record as $rec
  | (if $r == null then "no review by @starquake"
     elif $r.state == "APPROVED" and $r.commit.oid == $head then "@starquake approved its head"
     elif $r.state == "APPROVED" then "@starquake approved an older commit, \($r.commit.oid | sha7), not its head \($head | sha7)"
     elif $r.state == "CHANGES_REQUESTED" then "@starquake asked for changes"
     else "@starquake'"'"'s review was dismissed" end)
  + (if $rec == null then ""
     else ", but " + (if $rec.kind == "judged by Claude" then "Claude judged it" else "@starquake approved it" end)
       + " after a test at " + (if $rec.sha == $head then "its head" else "\($rec.sha | sha7), not its head" end)
     end);
def conflict:
  if .mergeable == "CONFLICTING" then "a conflict"
  elif .mergeable == "MERGEABLE" then "no conflict"
  else "conflict not known yet" end;
# Only an approving review on GitHub clears these (merge-pr, Step 1):
# CODEOWNERS paths, and Dependabot.
def github_only:
  .author.login == "dependabot"
  or any(.files.nodes[].path; startswith(".github/") or startswith("deployments/"));
def many_files: .changedFiles > (.files.nodes | length);
# merge-pr, #533: a record from chat makes it the Assistant'"'"'s until it is
# more than a day old (the same test as merge-pr'"'"'s day_old).
def merger:
  .headRefOid as $head | record as $rec | (.reviews.nodes[0] // null) as $r
  | ($r != null and $r.state == "APPROVED" and $r.commit.oid == $head) as $approved
  | if github_only then
      (if $approved then "the board session merges it"
       else "not approved yet: only an approving review on GitHub counts here, and the board session merges it" end)
    elif many_files then "more files than one read shows, so merge-gate.sh decides who must approve it; the board session merges it"
    elif ($rec.chat // false) then
      (if ($now | fromdateiso8601) - (record_at | fromdateiso8601) > 86400
       then "the board session merges it (approved in chat over a day ago)"
       else "the Assistant merges it (approved in chat)" end)
    elif $approved or ($rec != null and $rec.sha == $head) then "the board session merges it"
    elif $rec != null then "recorded at \($rec.sha | sha7): merge-gate.sh decides whether that covers the head; if so, the board session merges it"
    else "not approved yet: an approval on GitHub makes it the board session'"'"'s, one in chat the Assistant'"'"'s" end;
def latest: [(.comments.nodes[]?.createdAt), (.reviews.nodes[]?.submittedAt)] | map(select(. != null)) | max // "";
# What a Dependabot pull request changes that only @starquake approves:
# CODEOWNERS paths and the bundle (merge-pr, Dependabot). More files than
# one read shows count too.
def owners_only:
  .changedFiles > (.files.nodes | length)
  or any(.files.nodes[].path; startswith(".github/") or startswith("deployments/")
    or startswith("internal/web/static/js/"));

($board | map(.data.user.projectV2.items.nodes[]) | map(select(.content.number != null and .content.state == "OPEN"))
  | map({n: .content.number, title: .content.title, url: .content.url, lane: (.fieldValueByName.name // ""),
         last: (.content.comments.nodes[-1].createdAt // ""),
         subs: [.content.subIssues.nodes[]?.number]})) as $cards
| ($pulls.data.repository.pullRequests.nodes) as $prs
| "^(REVIEW )?(?<kind>ANSWER|TWO TICKS|WAITING|SETTLING) on #(?<n>[0-9]+)(?<rest>.*) (?<url>\\S+)$" as $qre
| ($questions | split("\n") | map(select(length > 0)
    | if test($qre) then capture($qre) else error("odd line from questions.sh: \(.)") end
    | .n |= tonumber)) as $qs
| (reduce $cards[] as $c ({}; .[$c.n | tostring] = $c.lane)) as $lane
| def pr_kind:
    [.closingIssuesReferences.nodes[].number | $lane[tostring] // empty] as $lanes
    | if any($lanes[]; . == "Your test") then "TEST"
      elif any($lanes[]; . == "Your review") then "REVIEW"
      elif .author.login == "dependabot" and owners_only then "REVIEW"
      else null end;
  ([$prs[] | . + {kind: pr_kind} | select(.kind != null)]) as $waiting_prs
| ([$waiting_prs[].closingIssuesReferences.nodes[].number]) as $covered
| def pr_lines($kind):
    $waiting_prs[] | select(.kind == $kind)
    | out("\($kind | ascii_downcase):\(.number):\(.headRefOid):\(latest)";
        "\($kind) #\(.number) \(.title) ("
        + (if .author.login == "dependabot" then "Dependabot"
           else [.closingIssuesReferences.nodes[] | "#\(.number)"] | join(", ") end)
        + "): \(approval); \(conflict); \(merger). \(.url)");
  def bare_cards($kind; $laneName):
    $cards[] | select(.lane == $laneName and (all(.n, .subs[]; . as $n | $covered | index([$n]) | not)))
    | out("\($kind | ascii_downcase):\(.n)::\(.last)"; card_text($kind) + ": no pull request closes it. \(.url)");
  [ pr_lines("TEST"), bare_cards("TEST"; "Your test"),
    pr_lines("REVIEW"), bare_cards("REVIEW"; "Your review"),
    ($qs[] | select(.kind == "WAITING")
      | out("answer:\(.n):\(.url):"; "ANSWER #\(.n)\(.rest) \(.url)")),
    (([$qs[].n]) as $asked
      | $cards[] | select(.lane == "Your input" and (.n as $n | $asked | index([$n]) | not))
      | out("answer:\(.n)::\(.last)"; card_text("ANSWER") + ": in Your input. \(.url)")),
    ($cards[] | select(.lane == "Your sign-off")
      | out("start:\(.n)::\(.last)"; card_text("START") + ". \(.url)")) ]
| if length == 0 and ($keys | not) then "NOTHING waits for @starquake." else .[] end
'

# waiting [--keys] [NOW]: what waits for @starquake, read from GitHub. Every
# read must succeed before anything is printed.
waiting() {
  local keys=false now tmp here
  if [ "${1:-}" = --keys ]; then
    keys=true
    shift
  fi
  case "${1:-}" in
    -*) echo "usage: board.sh waiting [--keys] [NOW]" >&2; exit 2 ;;
  esac
  now="${1:-$(date -u +%Y-%m-%dT%H:%M:%SZ)}"
  if [ $# -gt 1 ] || ! [[ "$now" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$ ]]; then
    echo "usage: board.sh waiting [--keys] [NOW], with NOW as GitHub writes it (2026-12-31T12:00:00Z)" >&2
    exit 2
  fi
  here="$(cd "$(dirname "$0")" && pwd)"
  tmp="$(mktemp -d)"
  # shellcheck disable=SC2064 # expand now: tmp is local
  trap "rm -rf '$tmp'" EXIT

  if ! gh api graphql --paginate -f query="query Board(\$endCursor: String) { user(login:\"$PROJECT_OWNER\"){ projectV2(number: $PROJECT_NUMBER){
      items(first:100, after:\$endCursor, orderBy:{field:POSITION, direction:ASC}){ pageInfo{ hasNextPage endCursor } nodes{
      fieldValueByName(name:\"Status\"){ ... on ProjectV2ItemFieldSingleSelectValue { name } }
      content{ ... on Issue { number title url state comments(last:1){ nodes{ createdAt } }
        subIssues(first:50){ nodes{ number } } } } } } } } }" \
      > "$tmp/board" 2> /dev/null ||
    ! jq -se 'length > 0 and all(.[]; .data.user.projectV2.items.nodes | type == "array")' \
      "$tmp/board" > /dev/null 2>&1; then
    echo "board.sh waiting: could not read the board" >&2
    exit 1
  fi
  if ! gh api graphql -f query="query Pulls { repository(owner:\"$REPO_OWNER\", name:\"$REPO_NAME\"){
      pullRequests(states:OPEN, first:100){ pageInfo{ hasNextPage } nodes{
      number title url headRefOid mergeable changedFiles author{ login }
      closingIssuesReferences(first:10){ nodes{ number } }
      files(first:100){ nodes{ path } }
      reviews(author:\"starquake\", states:[APPROVED, CHANGES_REQUESTED, DISMISSED], last:1){
        nodes{ state submittedAt commit{ oid } } }
      comments(last:100){ nodes{ createdAt author{ __typename login } editor{ login } body } } } } } }" \
      > "$tmp/pulls" 2> /dev/null ||
    ! jq -e '.data.repository.pullRequests | (.nodes | type == "array") and .pageInfo.hasNextPage == false' \
      "$tmp/pulls" > /dev/null 2>&1; then
    echo "board.sh waiting: could not read the open pull requests (or more than 100 are open)" >&2
    exit 1
  fi
  if ! bash "$here/questions.sh" open "$now" > "$tmp/questions" 2> /dev/null; then
    echo "board.sh waiting: could not read the open questions" >&2
    exit 1
  fi
  if ! jq -nr --argjson keys "$keys" --arg now "$now" --slurpfile board "$tmp/board" --slurpfile pulls "$tmp/pulls" \
    --rawfile questions "$tmp/questions" '$pulls[0] as $pulls | '"$WAITING_JQ" > "$tmp/out" 2> "$tmp/jq.err"; then
    echo "board.sh waiting: could not read the answers: $(cat "$tmp/jq.err")" >&2
    exit 1
  fi
  cat "$tmp/out"
}

case "${1:-}" in
  waiting)
    shift
    waiting "$@"
    ;;
  state)
    issue="$2"; want="$3"
    opt=$(option_id "$want")
    item=$(item_id "$issue")
    gh api graphql -f query="mutation{updateProjectV2ItemFieldValue(input:{
        projectId:\"$PROJECT_ID\", itemId:\"$item\", fieldId:\"$STATUS_FIELD_ID\",
        value:{singleSelectOptionId:\"$opt\"}}){projectV2Item{id}}}" >/dev/null
    # Record that this move was OURS, so the board monitor does not wake the
    # agent to report a change the agent just made. The monitor consumes (and
    # removes) the matching entry when it sees the transition.
    printf '%s|%s\n' "$issue" "$want" >> "$SELF_SET_FILE"
    echo "#$issue -> $want"
    ;;
  get)
    gh api graphql -f query="{ repository(owner:\"$REPO_OWNER\", name:\"$REPO_NAME\"){
        issue(number: $2){ projectItems(first:10){ nodes{ project{ id }
          fieldValueByName(name:\"Status\"){ ... on ProjectV2ItemFieldSingleSelectValue { name } } } } } } }" \
      --jq ".data.repository.issue.projectItems.nodes[] | select(.project.id==\"$PROJECT_ID\") | .fieldValueByName.name // \"(unset)\""
    ;;
  list)
    # The targeted query (1 GraphQL point a page) rather than `gh project
    # item-list` (~100 points a call), so a loop can afford it. Paged: the
    # board holds more than one page of 100 items (#197).
    gh api graphql --paginate -f query="query(\$endCursor: String) { user(login:\"$PROJECT_OWNER\"){ projectV2(number: $PROJECT_NUMBER){
        items(first:100, after:\$endCursor){ pageInfo{ hasNextPage endCursor } nodes{
        content{ ... on Issue { number } }
        fieldValueByName(name:\"Status\"){ ... on ProjectV2ItemFieldSingleSelectValue { name } } } } } } }" \
      --jq ".data.user.projectV2.items.nodes[] | select(.fieldValueByName.name==\"$2\") | .content.number // empty" | sort -n
    ;;
  states)
    gh api graphql -f query="{ user(login:\"$PROJECT_OWNER\"){ projectV2(number: $PROJECT_NUMBER){
        field(name:\"Status\"){ ... on ProjectV2SingleSelectField { options{ name } } } } } }" \
      --jq '.data.user.projectV2.field.options[].name'
    ;;
  *)
    sed -n '2,21p' "$0" | sed 's/^# \{0,1\}//'
    exit 1
    ;;
esac
