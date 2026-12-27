#!/usr/bin/env bash
# questions.sh: reads @starquake's answers to Claude's checkbox questions
# (#529). A question is a `<!-- question -->` line in a comment by
# @starquake-bot, a bold line, and one box per choice; it is answered when
# every question in the comment has exactly one tick by @starquake. Ticking a
# box edits Claude's comment, so a new-comment feed never shows it.
#
#   questions.sh poll DIR NOW   the board monitor's minute: print one line per
#                               answer that has not changed for a minute
#   questions.sh open NOW       a board pass: the state of every open question
#                               (the latest on each ticket with the `question`
#                               label, a ticket's last comment when it asks
#                               one, and each open review thread). It reads
#                               the 100 open tickets and 50 PRs updated last.
#
# NOW is the time as GitHub writes it (2026-12-23T10:00:00Z). `poll` keeps its
# state in DIR: `start`, `since`, `pending` (comment ids) and `done` (id|edit
# time). The first `poll`, or one whose DIR, `start` or `since` is gone or
# empty, only writes `start` and `since`; an edit from before `start` is never
# reported, so a restarted monitor doesn't repeat old answers. A failed call prints nothing, exits 1
# and keeps the state, so the next poll reads the same minutes again.
#
# The lines, one per comment:
#
#   ANSWER on #N: <question> = <choice>; ... <url>
#   TWO TICKS on #N: <question> <url>            every question ticked, one twice: ask which was meant
#   WAITING on #N: <question>; ... <url>         (open only) not every question has a tick
#   SETTLING on #N: changed less than a minute ago <url>   (open only)
#
# A review comment's line starts with REVIEW and names its file:
# `REVIEW ANSWER on #N path: ...`.
set -uo pipefail

repo="${GH_REPO:-starquake/voidmarch}"
owner="${repo%%/*}"
name="${repo#*/}"

# The jq that reads a comment. `verdict` gives {kind, text}, or null for a
# comment with no question in it.
LIB='
def boxre: "^\\s*[-*+]\\s+\\[(?<mark>[ xX])\\]\\s+(?<text>.*)$";
def clean: gsub("\t"; " ") | sub("^\\s+"; "") | sub("\\s+$"; "");
def short: (. // "the question")
  | if test("\\*\\*[^*]+\\*\\*") then capture("\\*\\*(?<t>[^*]+)\\*\\*").t else .[0:60] end
  | gsub("`|\u2b50\ufe0f?"; "") | clean | sub(":$"; "");
def lastidx($a): ($a | length) - 1;
def questions:
  gsub("\r"; "") | split("\n")
  | reduce .[] as $l ({qs: [], mode: "none"};
      if ($l | test("^\\s*<!--\\s*question\\s*-->\\s*$")) then
        .qs += [{title: null, boxes: []}] | .mode = "head"
      elif .mode == "none" then .
      elif ($l | test(boxre)) then
        ($l | capture(boxre)) as $b
        | .qs[lastidx(.qs)].boxes += [{ticked: ($b.mark != " "), text: $b.text}] | .mode = "boxes"
      # After the boxes, a blank line ends the question; any other line wraps a box.
      elif .mode == "boxes" then (if ($l | test("^\\s*$")) then .mode = "none" else . end)
      elif ($l | test("^\\s*$")) then .
      elif .qs[lastidx(.qs)].title == null then .qs[lastidx(.qs)].title = $l
      else . end)
  | .qs | map(select(.boxes | length > 0));
def ticks: [.boxes[] | select(.ticked)] | length;
def verdict:
  (.body | questions) as $all
  | if ($all | length) == 0 then null
    else
      # Only a tick by @starquake counts.
      (if (.editor.login // "") == "starquake" then $all
       else $all | map(.boxes |= map(.ticked = false)) end) as $qs
      | ($qs | map(select(ticks > 1))) as $two
      | ($qs | map(select(ticks == 0))) as $none
      | if ($none | length) > 0 then {kind: "WAITING", text: ($none | map(.title | short) | join("; "))}
        elif ($two | length) > 0 then {kind: "TWO TICKS", text: ($two | map(.title | short) | join("; "))}
        else {kind: "ANSWER", text: ($qs | map((.title | short) + " = "
          + (.boxes[] | select(.ticked) | .text | short)) | join("; "))}
        end
    end;
def age($now): ($now | fromdateiso8601) - (.lastEditedAt | fromdateiso8601);
def line($n; $v):
  (if .path then "REVIEW " else "" end) + $v.kind + " on #\($n)"
  + (if .path then " " + .path else "" end) + ": " + ($v.text | .[0:160]) + " " + .url;
'

# api ARGS...: gh api with stdout to $tmp/out; fails when gh fails or prints nothing.
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
api() {
  gh api "$@" > "$tmp/out" 2> /dev/null && [[ -s "$tmp/out" ]]
}

usage() {
  echo "usage: questions.sh poll DIR NOW | questions.sh open NOW" >&2
  exit 2
}

poll() {
  local dir="$1" now="$2" since f ids query
  mkdir -p "$dir" || exit 1
  if [[ ! -s "$dir/since" || ! -s "$dir/start" ]]; then
    echo "$now" > "$dir/start"
    echo "$now" > "$dir/since"
    exit 0
  fi
  # A minute early, for a local clock ahead of GitHub's, or a comment the list
  # shows late: a repeat is dropped below.
  since="$(jq -rn --arg s "$(cat "$dir/since")" '$s | fromdateiso8601 - 60 | todateiso8601')" || exit 1
  touch "$dir/pending" "$dir/done"

  # The REST lists go by updated_at, which a tick moves: they find the
  # comments to ask GraphQL about.
  : > "$tmp/new"
  for f in issues pulls; do
    # Every page: a monitor that goes on after a long stop reads up to a day (#552).
    api --paginate "repos/$repo/$f/comments?since=$since&per_page=100" || exit 1
    jq -r '.[] | select(.user.login == "starquake-bot")
      | select(.body // "" | test("<!--\\s*question\\s*-->")) | .node_id' "$tmp/out" >> "$tmp/new" || exit 1
  done
  sort -u "$dir/pending" "$tmp/new" | grep -E '^[A-Za-z0-9_=-]+$' > "$tmp/pending"
  mv "$tmp/pending" "$dir/pending"
  echo "$now" > "$dir/since"
  [[ -s "$dir/pending" ]] || exit 0

  ids="$(sed 's/.*/"&"/' "$dir/pending" | paste -sd, -)"
  query="{ nodes(ids:[$ids]) { __typename id
    ... on IssueComment { url body lastEditedAt editor { login } issue { number } }
    ... on PullRequestReviewComment { url body lastEditedAt editor { login } path pullRequest { number } } } }"
  if ! api graphql -f query="$query"; then
    # A deleted comment is a null node with a NOT_FOUND error: drop it, read the rest.
    jq -e '(.data.nodes | type) == "array" and all(.errors[]?; .type == "NOT_FOUND")' \
      "$tmp/out" > /dev/null 2>&1 || exit 1
  fi

  # One record per comment: keep (not a minute old yet), drop, or report.
  jq -r --arg now "$now" --arg start "$(cat "$dir/start")" --rawfile seen "$dir/done" "$LIB"'
    ($seen | split("\n")) as $seen
    | .data.nodes[] | select(. != null)
    | if (.editor.login // "") != "starquake" or .lastEditedAt == null then "drop"
      elif .lastEditedAt < $start then "drop"
      elif age($now) < 60 then "keep\t\(.id)"
      elif (.id + "|" + .lastEditedAt) as $k | any($seen[]; . == $k) then "drop"
      else (verdict) as $v
        | "done\t\(.id)|\(.lastEditedAt)\t"
          + (if $v == null or $v.kind == "WAITING" then "-"
             else line(.issue.number // .pullRequest.number; $v) end)
      end' "$tmp/out" > "$tmp/records" || exit 1

  : > "$tmp/pending"
  while IFS=$'\t' read -r action key text; do
    case "$action" in
      keep) echo "$key" >> "$tmp/pending" ;;
      done)
        # Printed first: a stop between the two repeats the line, never loses it.
        [[ "$text" == - ]] || echo "$text"
        echo "$key" >> "$dir/done"
        ;;
    esac
  done < "$tmp/records"
  mv "$tmp/pending" "$dir/pending"
}

open_questions() {
  local now="$1" c
  c="url body lastEditedAt author { login } editor { login }"
  api graphql -f query="{ repository(owner:\"$owner\", name:\"$name\") {
    asked: issues(states:OPEN, labels:[\"question\"], first:100) { nodes { number
      comments(last:100) { nodes { $c } } } }
    open: issues(states:OPEN, first:100, orderBy:{field:UPDATED_AT, direction:DESC}) { nodes { number comments(last:1) { nodes { $c } } } }
    pullRequests(states:OPEN, first:50, orderBy:{field:UPDATED_AT, direction:DESC}) { nodes { number
      reviewThreads(first:100) { nodes { isResolved comments(first:1) { nodes { path $c } } } } } } } }" || exit 1

  # A new question comment replaces the ones before it, so a ticket with the
  # question label counts only its latest. Any other ticket counts one only
  # while it is the ticket's last comment: a mockup's boxes, until Claude acts.
  jq -r --arg now "$now" "$LIB"'
    def mine: select(.author.login == "starquake-bot") | select((.body | questions | length) > 0);
    def show($n):
      if (.editor.login // "") == "starquake" and .lastEditedAt != null and age($now) < 60 then
        line($n; {kind: "SETTLING", text: "changed less than a minute ago"})
      else line($n; verdict) end;
    .data.repository
    | ([.asked.nodes[].number]) as $asked
    | (.asked.nodes[] | .number as $n
        | [.comments.nodes[] | mine] | last | select(. != null) | show($n)),
      (.open.nodes[] | .number as $n | select($asked | index([$n]) | not)
        | .comments.nodes[-1] | select(. != null) | mine | show($n)),
      (.pullRequests.nodes[] | .number as $n
        | .reviewThreads.nodes[] | select(.isResolved | not)
        | .comments.nodes[0] | select(. != null) | mine | show($n))' "$tmp/out" || exit 1
}

case "${1:-}" in
  poll)
    [[ $# -eq 3 ]] || usage
    poll "$2" "$3"
    ;;
  open)
    [[ $# -eq 2 ]] || usage
    open_questions "$2"
    ;;
  *) usage ;;
esac
