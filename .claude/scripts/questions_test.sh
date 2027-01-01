#!/usr/bin/env bash
# questions_test.sh: runs questions.sh against a stub gh that answers from
# files, and checks the lines it prints and the state it keeps.
set -uo pipefail

# git rebase -x sets GIT_DIR in a worktree; git here must see only this test's repositories (#631).
# shellcheck disable=SC2046 # one variable name per word
unset $(git rev-parse --local-env-vars)

script="$(cd "$(dirname "$0")" && pwd)/questions.sh"
failed=0
root="$(mktemp -d)" || exit 1
trap 'rm -rf "$root"' EXIT

fail() {
  echo "FAIL: $*" >&2
  failed=1
}

T0=2026-12-23T10:00:00Z

# The question from the try-out on #526, and two more.
q_card() {
  printf '%s\n' '<!-- question -->' \
    "**Who gets a card?** Tick one box. ⭐ is Claude's advice." '' \
    "- [$1] ⭐ **Only your own squadron**: at most 3 cards." \
    "- [$2] **Everyone**: your squadron first." \
    "- [$3] **Something else**, see my comment."
}
q_score() {
  printf '%s\n' '<!-- question -->' '**What does the score show?**' '' \
    "- [$1] ⭐ **Per player**" \
    "- [$2] **The team total**" \
    "- [$3] **Something else**, see my comment."
}
q_review() {
  printf '%s\n' 'The join screen shows through the intro.' '' '<!-- question -->' \
    "**What should happen?** Tick one box. ⭐ is Claude's advice." '' \
    "- [$1] **\`fix\`:** make the screens behind the intro inert, so the" \
    "  join screen shows faintly through it." \
    "- [$2] ⭐ **\`skip\`:** keep them hidden until the intro closes." \
    "- [$3] **\`ticket\`:** file it as a new ticket."
}
# The same, with the first box wrapped and no indent on its second line.
q_review_flat() {
  q_review "$@" | sed 's/^  join screen/join screen/'
}
# Boxes with no bold text, and a star with its emoji variation selector.
q_plain() {
  printf '%s\n' '<!-- question -->' '**Which map?**' '' \
    "- [$1] $(printf '\342\255\220\357\270\217') The small one" \
    "- [$2] The big one"
}
# Claude's test results tick boxes too, with no question mark.
results() {
  printf '%s\n' '**Works:**' '' '- [x] The card shows.' '- [x] The bar fills.'
}

# setup: a stub gh answering from files in $stub; nothing changed on GitHub.
setup() {
  stub="$(mktemp -d "$root/XXXXXX")"
  state="$stub/state"
  mkdir -p "$state"
  cat > "$stub/gh" << 'STUB'
#!/bin/sh
echo "gh $*" >> "$STUB/calls"
answer() {
  # FILE.fail: gh prints the file and still fails, as for a GraphQL error.
  if [ -f "$STUB/$1.fail" ]; then
    cat "$STUB/$1.fail"
    exit 1
  fi
  [ -f "$STUB/$1" ] || exit 1
  [ "$(cat "$STUB/$1")" != ERROR ] || exit 1
  cat "$STUB/$1"
  exit 0
}
case "$*" in
  *"nodes(ids"*) answer nodes.json ;;
  "api graphql"*) answer open.json ;;
  # With --paginate, gh prints each page's array in turn.
  *--paginate*"/issues/comments?since="*)
    [ ! -f "$STUB/issue_comments.page2.json" ] || {
      cat "$STUB/issue_comments.json" "$STUB/issue_comments.page2.json"
      exit 0
    }
    answer issue_comments.json
    ;;
  *"/issues/comments?since="*) answer issue_comments.json ;;
  *"/pulls/comments?since="*) answer review_comments.json ;;
esac
exit 1
STUB
  chmod +x "$stub/gh"
  echo '[]' > "$stub/issue_comments.json"
  echo '[]' > "$stub/review_comments.json"
  echo '{"data": {"nodes": []}}' > "$stub/nodes.json"
  poll "$T0"
}

teardown() {
  rm -rf "$stub"
}

# rest FILE LOGIN BODY [ID]: the REST list FILE holds one comment.
rest() {
  jq -n --arg login "$2" --arg body "$3" --arg id "${4:-IC_1}" \
    '[{node_id: $id, user: {login: $login}, body: $body}]' > "$stub/$1"
}

# node ID EDITOR EDITED BODY [PATH]: GraphQL's nodes() returns this comment,
# an issue comment on #526, or a review comment on #530 when PATH is given.
node() {
  jq -n --arg id "$1" --arg editor "$2" --arg at "$3" --arg body "$4" --arg path "${5:-}" '
    {__typename: "IssueComment", id: $id, body: $body, url: "https://example.test/\($id)",
     author: {login: "starquake-bot"},
     editor: (if $editor == "" then null else {login: $editor} end),
     lastEditedAt: (if $at == "" then null else $at end)}
    + (if $path == "" then {issue: {number: 526}}
       else {__typename: "PullRequestReviewComment", path: $path, pullRequest: {number: 530}} end)
    | {data: {nodes: [.]}}' > "$stub/nodes.json"
}

# poll NOW: run `questions.sh poll`, keeping what it prints in $out.
poll() {
  out=$(STUB="$stub" PATH="$stub:$PATH" bash "$script" poll "$state" "$1" 2>&1)
  code=$?
}

# open NOW: run `questions.sh open`, keeping what it prints in $out.
open() {
  out=$(STUB="$stub" PATH="$stub:$PATH" bash "$script" open "$1" 2>&1)
  code=$?
}

# want NAME LINES: the last run printed exactly LINES and exited 0.
want() {
  if [[ "$code" -ne 0 || "$out" != "$2" ]]; then
    fail "$1: got '$out' (exit $code), want '$2'"
  fi
}

# --- poll: what the board monitor prints ---

setup
rest issue_comments.json starquake-bot "$(q_card x ' ' ' ')"
node IC_1 starquake 2026-12-23T10:00:30Z "$(q_card x ' ' ' ')"
poll 2026-12-23T10:01:00Z
want "one tick, less than a minute old" ""
poll 2026-12-23T10:02:00Z
want "one tick" "ANSWER on #526: Who gets a card? = Only your own squadron https://example.test/IC_1"
# The REST list may show the same edit again; it is still one answer.
poll 2026-12-23T10:03:00Z
want "one tick, once" ""
teardown

setup
rest issue_comments.json starquake-bot "$(q_card x x ' ')"
node IC_1 starquake 2026-12-23T10:00:10Z "$(q_card x x ' ')"
poll 2026-12-23T10:01:10Z
want "two ticks" "TWO TICKS on #526: Who gets a card? https://example.test/IC_1"
teardown

setup
body="$(q_card ' ' x ' ')"$'\n\n'"$(q_score ' ' ' ' ' ')"
rest issue_comments.json starquake-bot "$body"
node IC_1 starquake 2026-12-23T10:00:10Z "$body"
poll 2026-12-23T10:01:10Z
want "one of two questions answered" ""
body="$(q_card ' ' x ' ')"$'\n\n'"$(q_score ' ' x ' ')"
rest issue_comments.json starquake-bot "$body"
node IC_1 starquake 2026-12-23T10:01:30Z "$body"
poll 2026-12-23T10:02:40Z
want "both questions answered" \
  "ANSWER on #526: Who gets a card? = Everyone; What does the score show? = The team total https://example.test/IC_1"
teardown

setup
rest issue_comments.json starquake-bot "$(q_card x ' ' ' ')"
node IC_1 starquake 2026-12-23T10:00:10Z "$(q_card x ' ' ' ')"
poll 2026-12-23T10:00:40Z
want "a tick changed within the minute, first" ""
rest issue_comments.json starquake-bot "$(q_card ' ' x ' ')"
node IC_1 starquake 2026-12-23T10:00:50Z "$(q_card ' ' x ' ')"
poll 2026-12-23T10:01:20Z
want "a tick changed within the minute, still settling" ""
echo '[]' > "$stub/issue_comments.json"
poll 2026-12-23T10:02:20Z
want "a tick changed within the minute" "ANSWER on #526: Who gets a card? = Everyone https://example.test/IC_1"
rest issue_comments.json starquake-bot "$(q_card ' ' ' ' x)"
node IC_1 starquake 2026-12-23T10:05:00Z "$(q_card ' ' ' ' x)"
poll 2026-12-23T10:06:20Z
want "a tick changed later is a new answer" \
  "ANSWER on #526: Who gets a card? = Something else https://example.test/IC_1"
teardown

setup
rest issue_comments.json starquake-bot "$(q_card x ' ' ' ')"
node IC_1 starquake-bot 2026-12-23T10:00:10Z "$(q_card x ' ' ' ')"
poll 2026-12-23T10:01:10Z
want "an edit by the bot" ""
poll 2026-12-23T10:02:10Z
want "an edit by the bot, later" ""
teardown

setup
rest issue_comments.json starquake-bot "$(q_card ' ' ' ' ' ')"
node IC_1 "" "" "$(q_card ' ' ' ' ' ')"
poll 2026-12-23T10:01:10Z
want "a new question, never edited" ""
teardown

setup
rest issue_comments.json starquake-bot "$(results)"
poll 2026-12-23T10:01:10Z
want "ticked boxes that aren't a question" ""
if grep -q 'api graphql' "$stub/calls"; then
  fail "ticked boxes that aren't a question: asked GraphQL: $(cat "$stub/calls")"
fi
teardown

setup
rest issue_comments.json starquake "$(q_card x ' ' ' ')"
poll 2026-12-23T10:01:10Z
want "a question mark in starquake's own comment" ""
teardown

setup
rest review_comments.json starquake-bot "$(q_review x ' ' ' ')" PRRC_1
node PRRC_1 starquake 2026-12-23T10:00:10Z "$(q_review x ' ' ' ')" frontend/src/intro.ts
poll 2026-12-23T10:01:10Z
want "a tick in a review comment" \
  "REVIEW ANSWER on #530 frontend/src/intro.ts: What should happen? = fix https://example.test/PRRC_1"
teardown

setup
echo ERROR > "$stub/issue_comments.json"
poll 2026-12-23T10:01:00Z
if [[ "$code" -eq 0 ]]; then
  fail "a failed REST call: exit 0, want an error"
fi
: > "$stub/calls"
rest issue_comments.json starquake-bot "$(q_card x ' ' ' ')"
node IC_1 starquake 2026-12-23T10:00:30Z "$(q_card x ' ' ' ')"
echo ERROR > "$stub/nodes.json"
poll 2026-12-23T10:02:00Z
if [[ "$code" -eq 0 || -n "$out" ]]; then
  fail "a failed GraphQL call: got '$out' (exit $code), want nothing and an error"
fi
# A minute early, for a local clock ahead of GitHub's, or a comment the list shows late.
if ! grep -q "since=2026-12-23T09:59:00Z" "$stub/calls"; then
  fail "a failed REST call: the next poll didn't start from the same time: $(cat "$stub/calls")"
fi
echo '[]' > "$stub/issue_comments.json"
node IC_1 starquake 2026-12-23T10:00:30Z "$(q_card x ' ' ' ')"
poll 2026-12-23T10:03:00Z
want "a tick made while the calls failed" \
  "ANSWER on #526: Who gets a card? = Only your own squadron https://example.test/IC_1"
teardown

setup
rest issue_comments.json starquake-bot "$(q_card x ' ' ' ')"
node IC_1 starquake 2026-12-23T10:00:10Z "$(q_card x ' ' ' ')"
jq '{data: {nodes: ([null] + .data.nodes)},
  errors: [{type: "NOT_FOUND", path: ["nodes", 0], message: "Could not resolve to a node"}]}' \
  "$stub/nodes.json" > "$stub/nodes.json.fail"
echo IC_0 > "$state/pending"
poll 2026-12-23T10:01:10Z
want "a deleted question comment" \
  "ANSWER on #526: Who gets a card? = Only your own squadron https://example.test/IC_1"
if [[ -s "$state/pending" ]]; then
  fail "a deleted question comment: still pending: $(cat "$state/pending")"
fi
jq '.errors[0].type = "FORBIDDEN"' "$stub/nodes.json.fail" > "$stub/x" && mv "$stub/x" "$stub/nodes.json.fail"
echo IC_0 > "$state/pending"
poll 2026-12-23T10:02:10Z
if [[ "$code" -eq 0 || -n "$out" ]]; then
  fail "another GraphQL error: got '$out' (exit $code), want nothing and an error"
fi
teardown

setup
rest issue_comments.json starquake-bot "$(q_card x ' ' ' ')"
node IC_1 starquake 2026-12-23T09:59:00Z "$(q_card x ' ' ' ')"
poll 2026-12-23T10:01:00Z
want "a tick from before the first poll" ""
teardown

setup
rm -rf "$state"
poll 2026-12-23T10:05:00Z
want "the state folder is gone" ""
rest issue_comments.json starquake-bot "$(q_card x ' ' ' ')"
node IC_1 starquake 2026-12-23T10:05:30Z "$(q_card x ' ' ' ')"
poll 2026-12-23T10:06:40Z
want "a tick after the state folder came back" \
  "ANSWER on #526: Who gets a card? = Only your own squadron https://example.test/IC_1"
teardown

setup
: > "$state/start"
rest issue_comments.json starquake-bot "$(q_card x ' ' ' ')"
node IC_1 starquake 2026-12-23T09:59:00Z "$(q_card x ' ' ' ')"
poll 2026-12-23T10:01:00Z
want "an empty start file starts again" ""
if [[ -f "$stub/calls" ]]; then
  fail "an empty start file: called gh: $(cat "$stub/calls")"
fi
if [[ "$(cat "$state/start")" != 2026-12-23T10:01:00Z ]]; then
  fail "an empty start file: start is '$(cat "$state/start")'"
fi
teardown

setup
rm -rf "$state"
mkdir -p "$state"
rest issue_comments.json starquake-bot "$(q_card x ' ' ' ')"
poll 2026-12-23T10:00:00Z
want "the first poll only starts the clock" ""
if [[ -f "$stub/calls" ]]; then
  fail "the first poll: called gh: $(cat "$stub/calls")"
fi
if [[ "$(cat "$state/since")" != 2026-12-23T10:00:00Z || "$(cat "$state/start")" != 2026-12-23T10:00:00Z ]]; then
  fail "the first poll: since is '$(cat "$state/since")', start '$(cat "$state/start")'"
fi
teardown

setup
rest review_comments.json starquake-bot "$(q_review_flat ' ' ' ' x)" PRRC_1
node PRRC_1 starquake 2026-12-23T10:00:10Z "$(q_review_flat ' ' ' ' x)" frontend/src/intro.ts
poll 2026-12-23T10:01:10Z
want "a box wrapped with no indent" \
  "REVIEW ANSWER on #530 frontend/src/intro.ts: What should happen? = ticket https://example.test/PRRC_1"
teardown

setup
body="$(q_card x x ' ')"$'\n\n'"$(q_score ' ' ' ' ' ')"
rest issue_comments.json starquake-bot "$body"
node IC_1 starquake 2026-12-23T10:00:10Z "$body"
poll 2026-12-23T10:01:10Z
want "two ticks while another question has none" ""
teardown

setup
rest issue_comments.json starquake-bot "$(q_plain x ' ')"
node IC_1 starquake 2026-12-23T10:00:10Z "$(q_plain x ' ')"
poll 2026-12-23T10:01:10Z
want "a star with a variation selector" "ANSWER on #526: Which map? = The small one https://example.test/IC_1"
teardown

setup
body="$(q_card x ' ' ' ')"$'\n\n'"$(results)"
rest issue_comments.json starquake-bot "$body"
node IC_1 starquake 2026-12-23T10:00:10Z "$body"
poll 2026-12-23T10:01:10Z
want "a blank line ends the question" "ANSWER on #526: Who gets a card? = Only your own squadron https://example.test/IC_1"
teardown

# A day of comments, read after a long stop, is more than one page.
setup
jq -n '[range(100) | {node_id: "IC_N\(.)", user: {login: "starquake"}, body: "A comment."}]' \
  > "$stub/issue_comments.json"
rest issue_comments.page2.json starquake-bot "$(q_card x ' ' ' ')"
node IC_1 starquake 2026-12-23T10:00:10Z "$(q_card x ' ' ' ')"
poll 2026-12-23T10:01:10Z
want "a question on the second page" "ANSWER on #526: Who gets a card? = Only your own squadron https://example.test/IC_1"
teardown

# --- open: what a board pass reads ---

# open_json ASKED THREADS [OPEN]: the open query's answer. ASKED are the
# tickets with the question label; OPEN, every open ticket with its last
# comment, gets them too.
open_json() {
  jq -n --argjson asked "$1" --argjson threads "$2" --argjson open "${3:-[]}" '{data: {repository: {
    asked: {nodes: $asked},
    open: {nodes: ([$asked[] | .comments.nodes |= .[-1:]] + $open)},
    pullRequests: {nodes: [{number: 530, reviewThreads: {nodes: $threads}}]}}}}' > "$stub/open.json"
}

# comment ID AUTHOR EDITOR EDITED BODY [PATH]: one comment as GraphQL gives it.
comment() {
  jq -n --arg id "$1" --arg author "$2" --arg editor "$3" --arg at "$4" --arg body "$5" --arg path "${6:-}" '
    {id: $id, body: $body, url: "https://example.test/\($id)", author: {login: $author},
     editor: (if $editor == "" then null else {login: $editor} end),
     lastEditedAt: (if $at == "" then null else $at end)}
    + (if $path == "" then {} else {path: $path} end)'
}

setup
old=$(comment IC_1 starquake-bot "" "" "$(q_card ' ' ' ' ' ')")
new=$(comment IC_2 starquake-bot starquake 2026-12-23T09:00:00Z "$(q_card ' ' x ' ')")
mine=$(comment IC_3 starquake "" "" "Some thoughts.")
waiting=$(comment IC_4 starquake-bot "" "" "$(q_score ' ' ' ' ' ')")
recent=$(comment IC_5 starquake-bot starquake 2026-12-23T09:59:30Z "$(q_score x ' ' ' ')")
botticked=$(comment IC_6 starquake-bot starquake-bot 2026-12-23T09:00:00Z "$(q_score x ' ' ' ')")
review=$(comment PRRC_1 starquake-bot starquake 2026-12-23T09:00:00Z "$(q_review ' ' x ' ')" a.ts)
resolved=$(comment PRRC_2 starquake-bot starquake 2026-12-23T09:00:00Z "$(q_review x ' ' ' ')" b.ts)
plain=$(comment PRRC_3 starquake-bot "" "" "A note." c.ts)
# A mockup has no boxes now, but a tick in an old one is still a go (#608).
mockup=$(printf '%s\n' '<!-- question -->' '**Does the mockup look right?** Tick one box.' '' \
  '- [x] **Build it like this**' '- [ ] **Change something**, see my comment.')
go=$(comment IC_7 starquake-bot starquake 2026-12-23T09:00:00Z "$mockup")
note=$(comment IC_8 starquake-bot "" "" "The build has started.")
open_json "[
  {\"number\": 526, \"comments\": {\"nodes\": [$old, $new, $mine]}},
  {\"number\": 527, \"comments\": {\"nodes\": [$waiting]}},
  {\"number\": 528, \"comments\": {\"nodes\": [$recent]}},
  {\"number\": 529, \"comments\": {\"nodes\": [$botticked]}},
  {\"number\": 531, \"comments\": {\"nodes\": [$mine]}}]" "[
  {\"isResolved\": false, \"comments\": {\"nodes\": [$review]}},
  {\"isResolved\": true, \"comments\": {\"nodes\": [$resolved]}},
  {\"isResolved\": false, \"comments\": {\"nodes\": [$plain]}}]" "[
  {\"number\": 532, \"comments\": {\"nodes\": [$go]}},
  {\"number\": 533, \"comments\": {\"nodes\": [$note]}},
  {\"number\": 534, \"comments\": {\"nodes\": [$mine]}},
  {\"number\": 535, \"comments\": {\"nodes\": []}}]"
open "$T0"
want "open" "ANSWER on #526: Who gets a card? = Everyone https://example.test/IC_2
WAITING on #527: What does the score show? https://example.test/IC_4
SETTLING on #528: changed less than a minute ago https://example.test/IC_5
WAITING on #529: What does the score show? https://example.test/IC_6
ANSWER on #532: Does the mockup look right? = Build it like this https://example.test/IC_7
REVIEW ANSWER on #530 a.ts: What should happen? = skip https://example.test/PRRC_1"
if ! grep -q 'pullRequests(states:OPEN, first:50, orderBy:{field:UPDATED_AT, direction:DESC})' "$stub/calls"; then
  fail "open: the pull requests updated last don't come first: $(cat "$stub/calls")"
fi
teardown

setup
echo ERROR > "$stub/open.json"
open "$T0"
if [[ "$code" -eq 0 ]]; then
  fail "open, failed call: exit 0, want an error"
fi
teardown

if [[ "$failed" -ne 0 ]]; then
  exit 1
fi
echo "questions_test.sh: ok"
