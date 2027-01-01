#!/usr/bin/env bash
# board_test.sh: runs `board.sh waiting` against a stub gh that answers from
# files, and checks the lines it prints. questions.sh runs for real, beside
# board.sh, against the same stub.
set -uo pipefail

# git rebase -x sets GIT_DIR in a worktree; git here must see only this test's repositories (#631).
# shellcheck disable=SC2046 # one variable name per word
unset $(git rev-parse --local-env-vars)

script="$(cd "$(dirname "$0")" && pwd)/board.sh"
failed=0
root="$(mktemp -d)" || exit 1
trap 'rm -rf "$root"' EXIT

fail() {
  echo "FAIL: $*" >&2
  failed=1
}

NOW=2026-12-31T12:00:00Z
HEAD=1111111111111111111111111111111111111111
OLD=2222222222222222222222222222222222222222
U=https://github.com/starquake/voidmarch
# What the merge part of a line says for a pull request that is not approved yet.
NA="not approved yet: an approval on GitHub makes it the board session's, one in chat the Assistant's"
GH="not approved yet: only an approving review on GitHub counts here, and the board session merges it"
# A record of an older commit may cover a clean rebase: merge-gate.sh decides.
RB="recorded at 2222222: merge-gate.sh decides whether that covers the head; if so, the board session merges it"
MANY="more files than one read shows: merge-gate.sh decides who must approve it, and merge-pr who merges it"

# setup: a stub gh answering from files in $stub, with an empty board, no
# pull requests and no questions. A file holding ERROR makes that call fail.
setup() {
  stub="$(mktemp -d "$root/XXXXXX")"
  cat > "$stub/gh" << 'STUB'
#!/bin/sh
echo "gh $*" >> "$STUB/calls"
answer() {
  [ -f "$STUB/$1" ] || exit 1
  [ "$(cat "$STUB/$1")" != ERROR ] || exit 1
  cat "$STUB/$1"
  exit 0
}
case "$*" in
  # With --paginate, gh prints each page's answer in turn.
  *"query Board"*)
    [ ! -f "$STUB/board.page2.json" ] || {
      cat "$STUB/board.json" "$STUB/board.page2.json"
      exit 0
    }
    answer board.json
    ;;
  *"query Pulls"*) answer pulls.json ;;
  *"asked: issues"*) answer questions.json ;;
esac
exit 1
STUB
  chmod +x "$stub/gh"
  : > "$stub/cards"
  : > "$stub/pulls"
  : > "$stub/asked"
  has_next=false
}

teardown() {
  rm -rf "$stub"
}

# card N LANE [LAST] [SUBS]: issue N sits in LANE, its last comment at LAST,
# with the sub-issues SUBS, a JSON array of numbers.
card() {
  jq -cn --argjson n "$1" --arg lane "$2" --arg last "${3:-2026-12-30T09:00:00Z}" --argjson subs "${4:-[]}" '{
    fieldValueByName: {name: $lane},
    content: {number: $n, title: "Ticket \($n)", url: "https://github.com/starquake/voidmarch/issues/\($n)",
      state: "OPEN", comments: {nodes: [{createdAt: $last}]},
      subIssues: {nodes: [$subs[] | {number: .}]}}}' >> "$stub/cards"
}

# pull N CLOSES [OVERRIDES]: an open pull request N by starquake-bot that
# closes issue CLOSES, at $HEAD with no conflict and no review, with the JSON
# object OVERRIDES merged over it.
pull() {
  jq -cn --argjson n "$1" --argjson closes "$2" --arg head "$HEAD" --argjson over "${3:-{\}}" '{
    number: $n, title: "Change \($n)", url: "https://github.com/starquake/voidmarch/pull/\($n)",
    headRefOid: $head, mergeable: "MERGEABLE", changedFiles: 1,
    author: {login: "starquake-bot"},
    closingIssuesReferences: {nodes: [{number: $closes}]},
    files: {nodes: [{path: "a.go"}]},
    reviews: {nodes: []}, comments: {nodes: []}} + $over' >> "$stub/pulls"
}

# review STATE SHA [AT]: @starquake's latest review, as a pull's override.
review() {
  printf '{"reviews": {"nodes": [{"state": "%s", "submittedAt": "%s", "commit": {"oid": "%s"}}]}}' \
    "$1" "${3:-2026-12-31T10:00:00Z}" "$2"
}

# record BODY [AT]: a comment by starquake-bot, as a pull's override.
record() {
  jq -cn --arg body "$1" --arg at "${2:-2026-12-31T11:00:00Z}" '{comments: {nodes: [
    {createdAt: $at, author: {__typename: "User", login: "starquake-bot"}, editor: null, body: $body}]}}'
}

# ask N TICK: issue N has the question label, and its question comment has
# its first box ticked by @starquake when TICK is x.
ask() {
  jq -cn --argjson n "$1" --arg tick "$2" '{number: $n, comments: {nodes: [{
    url: "https://example.test/IC_\($n)",
    body: "<!-- question -->\n**Who gets a card?**\n\n- [\($tick)] **Your squadron**\n- [ ] **Everyone**",
    lastEditedAt: (if $tick == "x" then "2026-12-31T09:00:00Z" else null end),
    author: {login: "starquake-bot"},
    editor: (if $tick == "x" then {login: "starquake"} else null end)}]}}' >> "$stub/asked"
}

# fixtures: writes the stub's answers from the cards, pulls and questions.
fixtures() {
  jq -s '{data: {user: {projectV2: {items: {pageInfo: {hasNextPage: false, endCursor: null}, nodes: .}}}}}' \
    "$stub/cards" > "$stub/board.json"
  jq -s --argjson next "$has_next" \
    '{data: {repository: {pullRequests: {pageInfo: {hasNextPage: $next}, nodes: .}}}}' \
    "$stub/pulls" > "$stub/pulls.json"
  jq -s '{data: {repository: {asked: {nodes: .}, open: {nodes: []}, pullRequests: {nodes: []}}}}' \
    "$stub/asked" > "$stub/questions.json"
}

# waiting [ARGS...]: runs `board.sh waiting ARGS... NOW`, keeping stdout in
# $out, stderr in $err and the exit status in $code.
waiting() {
  out=$(STUB="$stub" PATH="$stub:$PATH" bash "$script" waiting "$@" "$NOW" 2> "$stub/err")
  code=$?
  err=$(cat "$stub/err")
}

# want NAME LINES: the last run printed exactly LINES and exited 0.
want() {
  if [[ "$code" -ne 0 || "$out" != "$2" ]]; then
    fail "$1: got '$out' (exit $code, stderr '$err'), want '$2'"
  fi
}

# want_failed NAME: the last run printed nothing, said why, and exited 1.
want_failed() {
  if [[ "$code" -ne 1 || -n "$out" || "$err" != *"board.sh waiting: could not read"* ]]; then
    fail "$1: got '$out' (exit $code, stderr '$err'), want nothing on stdout, an error and exit 1"
  fi
}

# --- what waits ---

setup
fixtures
waiting
want "nothing waits" "NOTHING waits for @starquake."
teardown

setup
card 413 "Your test"
pull 602 413 "$(review APPROVED "$HEAD")"
fixtures
waiting
want "an approved head" \
  "TEST #602 Change 602 (#413): @starquake approved its head; no conflict; the board session merges it. $U/pull/602"
teardown

setup
card 413 "Your test"
pull 602 413 "$(review APPROVED "$OLD")"
fixtures
waiting
want "an approval of an older commit" \
  "TEST #602 Change 602 (#413): @starquake approved an older commit, 2222222, not its head 1111111; no conflict; $NA. $U/pull/602"
teardown

setup
card 413 "Your review"
pull 602 413 '{"mergeable": "CONFLICTING"}'
card 414 "Your review"
pull 603 414 "$(jq -cn --argjson r "$(review DISMISSED "$HEAD")" '$r + {mergeable: "UNKNOWN"}')"
card 415 "Your review"
pull 604 415 "$(review CHANGES_REQUESTED "$HEAD")"
fixtures
waiting
want "a conflict, a dismissed review, changes asked for" \
  "REVIEW #602 Change 602 (#413): no review by @starquake; a conflict; $NA. $U/pull/602
REVIEW #603 Change 603 (#414): @starquake's review was dismissed; conflict not known yet; $NA. $U/pull/603
REVIEW #604 Change 604 (#415): @starquake asked for changes; no conflict; $NA. $U/pull/604"
teardown

setup
card 413 "Your test"
pull 602 413 "$(record "Tested and approved by @starquake at $HEAD: \"works\" (in chat)")"
card 414 "Your test"
pull 603 414 "$(record "Tested and approved by @starquake at $OLD: \"works\"")"
card 415 "Your test"
pull 604 415 "$(record "Tested and judged by Claude at $HEAD: nothing for @starquake.")"
card 416 "Your test"
pull 605 416 "$(record "Tested and approved by @starquake at $OLD: \"works\" (in chat)")"
fixtures
waiting
want "a recorded approval decides who merges" \
  "TEST #602 Change 602 (#413): no review by @starquake, but @starquake approved it after a test at its head; no conflict; the Assistant merges it (approved in chat). $U/pull/602
TEST #603 Change 603 (#414): no review by @starquake, but @starquake approved it after a test at 2222222, not its head; no conflict; $RB. $U/pull/603
TEST #604 Change 604 (#415): no review by @starquake, but Claude judged it after a test at its head; no conflict; the board session merges it. $U/pull/604
TEST #605 Change 605 (#416): no review by @starquake, but @starquake approved it after a test at 2222222, not its head; no conflict; the Assistant merges it (approved in chat). $U/pull/605"
teardown

# After a day, a pass merges a PR approved in chat (merge-pr, #533).
setup
card 413 "Your test"
pull 602 413 "$(record "Tested and approved by @starquake at $HEAD: \"works\" (in chat)" 2026-12-30T11:59:00Z)"
card 414 "Your test"
pull 603 414 "$(record "Tested and approved by @starquake at $HEAD: \"works\" (in chat)" 2026-12-30T12:00:00Z)"
fixtures
waiting
want "a record from chat, more than and exactly a day old" \
  "TEST #602 Change 602 (#413): no review by @starquake, but @starquake approved it after a test at its head; no conflict; the board session merges it (approved in chat over a day ago). $U/pull/602
TEST #603 Change 603 (#414): no review by @starquake, but @starquake approved it after a test at its head; no conflict; the Assistant merges it (approved in chat). $U/pull/603"
teardown

# A PR that touches .github/ or deployments/ needs a review on GitHub:
# a record from chat or after a test doesn't count there.
setup
card 413 "Your test"
pull 602 413 "$(record "Tested and approved by @starquake at $HEAD: \"works\" (in chat)" |
  jq -c '. + {files: {nodes: [{path: ".github/workflows/ci.yml"}]}}')"
card 414 "Your review"
pull 603 414 "$(review APPROVED "$HEAD" | jq -c '. + {files: {nodes: [{path: "deployments/podman/deploy.sh"}]}}')"
card 415 "Your review"
pull 604 415 "$(record "Tested and judged by Claude at $HEAD: nothing for @starquake." |
  jq -c '. + {changedFiles: 101}')"
card 416 "Your review"
pull 605 416 "$(review APPROVED "$OLD" | jq -c '. + {files: {nodes: [{path: ".github/CODEOWNERS"}]}}')"
card 417 "Your review"
pull 606 417 "$(record "Tested and judged by Claude at $HEAD: nothing for @starquake." |
  jq -c '. + {files: {nodes: [{path: "deployments/README.md"}]}}')"
card 418 "Your test"
pull 607 418 "$(record "Tested and approved by @starquake at $HEAD: \"works\" (in chat)" |
  jq -c '. + {changedFiles: 101}')"
fixtures
waiting
want "a PR only a review on GitHub clears" \
  "TEST #602 Change 602 (#413): no review by @starquake, but @starquake approved it after a test at its head; no conflict; $GH. $U/pull/602
TEST #607 Change 607 (#418): no review by @starquake, but @starquake approved it after a test at its head; no conflict; $MANY. $U/pull/607
REVIEW #603 Change 603 (#414): @starquake approved its head; no conflict; the board session merges it. $U/pull/603
REVIEW #604 Change 604 (#415): no review by @starquake, but Claude judged it after a test at its head; no conflict; $MANY. $U/pull/604
REVIEW #605 Change 605 (#416): @starquake approved an older commit, 2222222, not its head 1111111; no conflict; $GH. $U/pull/605
REVIEW #606 Change 606 (#417): no review by @starquake, but Claude judged it after a test at its head; no conflict; $GH. $U/pull/606"
teardown

# A record by anyone but starquake-bot, or edited by someone else, is no record.
setup
card 413 "Your test"
pull 602 413 "$(record "Tested and approved by @starquake at $HEAD: \"works\" (in chat)" |
  jq -c '.comments.nodes[0].editor = {login: "someone"}')"
fixtures
waiting
want "an edited record" \
  "TEST #602 Change 602 (#413): no review by @starquake; no conflict; $NA. $U/pull/602"
teardown

setup
card 413 "Your test"
card 600 "Build"
pull 601 600
fixtures
waiting
want "a card with no open pull request, and one in Build" \
  "TEST #413 Ticket 413: no pull request closes it. $U/issues/413"
teardown

# A parent whose sub-issue's pull request is listed has no line of its own.
setup
card 584 "Your review" "" "[594, 598]"
card 594 "Your review"
pull 593 594
card 481 "Your test" "" "[543]"
fixtures
waiting
want "a parent with a sub-issue's pull request" \
  "TEST #481 Ticket 481: no pull request closes it. $U/issues/481
REVIEW #593 Change 593 (#594): no review by @starquake; no conflict; $NA. $U/pull/593"
teardown

setup
pull 572 0 '{"author": {"login": "dependabot"}, "closingIssuesReferences": {"nodes": []}, "files": {"nodes": [{"path": ".github/workflows/ci.yml"}]}}'
pull 573 0 '{"author": {"login": "dependabot"}, "closingIssuesReferences": {"nodes": []}, "files": {"nodes": [{"path": "go.mod"}]}}'
pull 574 0 '{"author": {"login": "dependabot"}, "closingIssuesReferences": {"nodes": []}, "changedFiles": 101}'
pull 575 0 '{"author": {"login": "dependabot"}, "closingIssuesReferences": {"nodes": []}, "files": {"nodes": [{"path": "internal/web/static/js/main.js"}]}}'
fixtures
waiting
want "Dependabot's pull requests that wait for an approving review" \
  "REVIEW #572 Change 572 (Dependabot): no review by @starquake; no conflict; $GH. $U/pull/572
REVIEW #574 Change 574 (Dependabot): no review by @starquake; no conflict; $GH. $U/pull/574
REVIEW #575 Change 575 (Dependabot): no review by @starquake; no conflict; $GH. $U/pull/575"
teardown

setup
card 610 "Your input"
ask 610 x
card 611 "Your input"
ask 611 ' '
card 612 "Your input"
ask 620 ' '
card 630 "Your sign-off"
card 631 "Backlog"
fixtures
waiting
want "questions with and without a tick, and cards to start" \
  "ANSWER #611: Who gets a card? https://example.test/IC_611
ANSWER #620: Who gets a card? https://example.test/IC_620
ANSWER #612 Ticket 612: in Your input. $U/issues/612
START #630 Ticket 630. $U/issues/630"
teardown

# The board holds more than one page.
setup
card 630 "Your sign-off"
fixtures
mv "$stub/board.json" "$stub/board.page2.json"
: > "$stub/cards"
card 413 "Your test"
fixtures
waiting
want "a board on two pages" \
  "TEST #413 Ticket 413: no pull request closes it. $U/issues/413
START #630 Ticket 630. $U/issues/630"
if ! grep -q -- '--paginate' "$stub/calls"; then
  fail "the board read doesn't page: $(cat "$stub/calls")"
fi
teardown

# --keys: a key per line, which a new commit or a new comment changes.
setup
card 413 "Your test"
pull 602 413 "$(jq -cn --argjson r "$(review APPROVED "$HEAD" 2026-12-31T10:00:00Z)" \
  --argjson c "$(record "A comment." 2026-12-31T11:00:00Z)" '$r + $c')"
card 414 "Your review" 2026-12-29T08:00:00Z
ask 611 ' '
card 630 "Your sign-off" 2026-12-30T07:00:00Z
fixtures
waiting --keys
want "keys" \
  "test:602:$HEAD:2026-12-31T11:00:00Z	TEST #602 Change 602 (#413): @starquake approved its head; no conflict; the board session merges it. $U/pull/602
review:414::2026-12-29T08:00:00Z	REVIEW #414 Ticket 414: no pull request closes it. $U/issues/414
answer:611:https://example.test/IC_611:	ANSWER #611: Who gets a card? https://example.test/IC_611
start:630::2026-12-30T07:00:00Z	START #630 Ticket 630. $U/issues/630"
teardown

# A review newer than the last comment makes the item new too (#602).
setup
card 413 "Your test"
pull 602 413 "$(jq -cn --argjson r "$(review APPROVED "$HEAD" 2026-12-31T11:30:00Z)" \
  --argjson c "$(record "A comment." 2026-12-31T11:00:00Z)" '$r + $c')"
fixtures
waiting --keys
want "keys, a review after the last comment" \
  "test:602:$HEAD:2026-12-31T11:30:00Z	TEST #602 Change 602 (#413): @starquake approved its head; no conflict; the board session merges it. $U/pull/602"
teardown

setup
fixtures
waiting --keys
want "keys, nothing waits" ""
teardown

# --- a failed read prints no list ---

for f in board.json pulls.json questions.json; do
  setup
  card 413 "Your test"
  card 630 "Your sign-off"
  pull 602 413
  ask 611 ' '
  fixtures
  echo ERROR > "$stub/$f"
  waiting
  want_failed "a failed read of $f"
  waiting --keys
  want_failed "a failed read of $f, with keys"
  teardown
done

setup
card 630 "Your sign-off"
fixtures
echo '{"data": null, "errors": [{"message": "rate limited"}]}' > "$stub/board.json"
waiting
want_failed "a board answer with no data"
teardown

setup
card 630 "Your sign-off"
fixtures
echo '{"data": {"repository": {"pullRequests": null}}}' > "$stub/pulls.json"
waiting
want_failed "a pull request answer with no list"
teardown

setup
card 413 "Your test"
pull 602 413 '{"closingIssuesReferences": null}'
fixtures
waiting
want_failed "a pull request with no list of the issues it closes"
teardown

# questions.sh prints a line board.sh can't read: here, one with no address.
setup
ask 611 ' '
jq -c '.comments.nodes[0].url = ""' "$stub/asked" > "$stub/asked.new"
mv "$stub/asked.new" "$stub/asked"
fixtures
waiting
want_failed "a line from questions.sh that board.sh can't read"
teardown

setup
card 630 "Your sign-off"
has_next=true
fixtures
waiting
want_failed "more open pull requests than one page"
teardown

setup
fixtures
for args in "--nope $NOW" "yesterday" "$NOW $NOW"; do
  # shellcheck disable=SC2086 # split on purpose
  STUB="$stub" PATH="$stub:$PATH" bash "$script" waiting $args > /dev/null 2>&1
  if [[ $? -ne 2 ]]; then
    fail "bad arguments '$args': want exit 2"
  fi
done
teardown

if [[ "$failed" -ne 0 ]]; then
  exit 1
fi
echo "board_test.sh: ok"
