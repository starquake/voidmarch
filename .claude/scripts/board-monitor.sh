#!/usr/bin/env bash
# board-monitor.sh: the board loop's persistent monitor (work-the-board, Loop
# form). It polls GitHub every minute and prints one line per event that a
# board pass acts on; a quiet minute prints nothing.
#
# Start it from inside the Voidmarch checkout or one of its worktrees:
# board-loop-check.sh finds it by this file name and by the folder it runs in.
#
#   bash .claude/scripts/board-monitor.sh
#
# The app stops a monitor after 30 minutes, and the board session starts the
# next (#552). So as it looks, the monitor saves what it saw: the time,
# the board, the approvals, the `hold` labels, `main`, the comments it printed
# and the questions' state. A new monitor goes on from there and looks at once,
# so an event between two monitors prints once. A saved state more than a day
# old, or one it can't read, is dropped: the monitor starts from the present,
# and says so in a STARTED line. A monitor holds its state folder with a pid
# file; a second one on the same folder prints MONITOR ALREADY RUNNING and stops.
# The state lives in board-monitor/ in the main checkout's .git, which a
# restart doesn't empty, or in BOARD_MONITOR_STATE (the tests set it).
# pipefail is LOAD-BEARING: every snapshot ends in `| sort`, and without it a
# failed `gh` returns 0 with no output, so every guard silently passes.
set -o pipefail
R=starquake/voidmarch
SELF="${BOARD_SELF_SET_FILE:-${TMPDIR:-/tmp}/voidmarch-board-selfset}"
HERE="$(cd "$(dirname "$0")" && pwd)"
if [ -z "${BOARD_MONITOR_STATE:-}" ]; then
  if common=$(git -C "$HERE" rev-parse --path-format=absolute --git-common-dir 2>/dev/null); then
    BOARD_MONITOR_STATE="$common/board-monitor"
  else
    BOARD_MONITOR_STATE="${TMPDIR:-/tmp}/voidmarch-board-monitor"
  fi
fi
STATE=$BOARD_MONITOR_STATE
# questions.sh keeps the question comments still waiting for a minute's quiet here.
QDIR="$STATE/questions"
mkdir -p "$QDIR" || exit 1
# One monitor per state folder: a second would print every event twice and
# race the first on the files. A pid file whose process is gone, or isn't a
# monitor, is taken over.
PIDF="$STATE/pid"
if held=$(cat "$PIDF" 2>/dev/null) && [ -n "$held" ] && [ "$held" != $$ ] && kill -0 "$held" 2>/dev/null &&
  ps -o command= -p "$held" 2>/dev/null | grep -q 'board-monitor\.sh'; then
  echo "MONITOR ALREADY RUNNING: pid $held keeps $STATE, so this one stops"
  exit 1
fi
echo $$ > "$PIDF" || exit 1
trap '[ "$(cat "$PIDF" 2>/dev/null)" = $$ ] && rm -f "$PIDF"' EXIT
trap 'exit 130' INT
# Comments are read from a minute before the last look, for a local clock
# ahead of GitHub's or a comment the list shows late; `seen` drops repeats.
OVERLAP=60
MAX_AGE=86400
# Paged: the board outgrew one page of 100 items, and cards past it went unseen (#197).
GQ='query($endCursor: String) { user(login:"starquake"){ projectV2(number:6){
  items(first:100, after:$endCursor){ pageInfo{ hasNextPage endCursor } nodes{
  content{ ... on Issue { number } }
  fieldValueByName(name:"Status"){ ... on ProjectV2ItemFieldSingleSelectValue { name } }
}}}}}'
# No `|| true` on a snapshot: a failed call must FAIL so the diff is skipped.
snap_board(){ gh api graphql --paginate -f query="$GQ" --jq '.data.user.projectV2.items.nodes[]
  | select(.content.number != null) | "\(.content.number)|\(.fieldValueByName.name // "none")"' 2>/dev/null | sort -n; }
# One line per approval by starquake on an open PR; a re-approval after a push is a new line.
# Filtered on the server: every thread reply adds a COMMENTED review, so a PR's first 100 miss new ones.
AQ='{ repository(owner:"starquake", name:"voidmarch"){ pullRequests(states:OPEN, first:50){ nodes{ number
  reviews(states:[APPROVED], author:"starquake", last:20){ nodes{ submittedAt } } } } } }'
snap_approved(){ gh api graphql -f query="$AQ" --jq '.data.repository.pullRequests.nodes[]
  | .number as $n | .reviews.nodes[] | "\($n)|\(.submittedAt)"' 2>/dev/null | sort; }
snap_hold(){ gh issue list -R $R --state open --label hold --json number -q '.[].number' 2>/dev/null | sort; }
snap_main(){ gh run list -R $R --branch main --workflow CI --limit 1 \
  --json conclusion -q '.[0].conclusion // "none"' 2>/dev/null || echo none; }
# `main` moving means something merged, which is the signal a pass most often
# used to get by being told.
snap_head(){ gh api repos/$R/commits/main --jq '.sha' 2>/dev/null; }

cards(){ printf '%s\n' "$1" | grep -c '|'; }

# Claude's own: by starquake-bot, or posted through starquake with the robot line before the bot.
MINE='def mine: .user.login == "starquake-bot" or (.user.login == "starquake"
  and .created_at < "2026-11-27T21:00:00Z" and (.body | startswith("> 🤖")));
def flat: gsub("[\r\n\t]"; " ");'
# new_only: reads `id|updated_at<TAB>line` and prints each line not printed before.
new_only(){
  local key line
  while IFS=$'\t' read -r key line; do
    [ -n "$key" ] || continue
    grep -qxF "$key" "$STATE/seen" 2>/dev/null && continue
    # Printed first: a stop between the two repeats the line, never loses it.
    printf '%s\n' "$line"
    printf '%s\n' "$key" >> "$STATE/seen"
  done
}
# comments PATH FORMAT: the comments on PATH changed since $from, as FORMAT
# (a jq string) makes them, each once. Fails when gh fails.
comments(){
  local out
  out=$(gh api --paginate "repos/$R/$1?since=$from&per_page=100" \
    --jq "$MINE"'.[] | select(mine | not) | "\(.node_id)|\(.updated_at)\t" + '"$2" 2>/dev/null) || return 1
  printf '%s\n' "$out" | new_only
}

# resumable NOW: the saved state is whole, readable and at most a day old.
resumable(){
  local f
  for f in since board approved hold main head; do [ -f "$STATE/$f" ] || return 1; done
  [ -s "$STATE/board" ] && ! grep -qvE '^[0-9]+\|' "$STATE/board" || return 1
  jq -en --arg was "$(cat "$STATE/since")" --arg now "$1" --argjson max "$MAX_AGE" \
    '($now | fromdateiso8601) - ($was | fromdateiso8601) | . >= 0 and . <= $max' > /dev/null 2>&1
}
# Each file is written whole or not at all, and right after its lines print:
# the app may stop the monitor at any moment, also in the middle of a look.
put(){ printf '%s\n' "$2" > "$STATE/$1.tmp" && mv "$STATE/$1.tmp" "$STATE/$1"; }
save(){
  put board "$prev_s"; put approved "$prev_a"; put hold "$prev_h"
  put main "$prev_main"; put head "$prev_head"; put since "$since"
}

start=$(date -u +%Y-%m-%dT%H:%M:%SZ)
if resumable "$start"; then
  since=$(cat "$STATE/since"); prev_s=$(cat "$STATE/board"); prev_a=$(cat "$STATE/approved")
  prev_h=$(cat "$STATE/hold"); prev_main=$(cat "$STATE/main"); prev_head=$(cat "$STATE/head")
  most=$(cards "$prev_s")
  look_now=yes
else
  rm -f "$STATE/since" "$STATE/board" "$STATE/approved" "$STATE/hold" \
    "$STATE/main" "$STATE/head" "$STATE/seen"
  rm -rf "$QDIR" && mkdir -p "$QDIR" || exit 1
  echo "STARTED from the present: no saved state, or it was unreadable or over a day old"
  since=$start
  # Guard the initialisation too: a failed first call would start from a lie.
  # An empty board is not a failure, so wait only on the call itself. A paged
  # read can also come back short without failing (#295): count the cards, start
  # from the larger of two reads, and skip any later read well under the most seen.
  until prev_s=$(snap_board) && again=$(snap_board); do sleep 30; done
  [ "$(cards "$again")" -gt "$(cards "$prev_s")" ] && prev_s=$again
  most=$(cards "$prev_s")
  # A failed first read would report every standing approval as new.
  until prev_a=$(snap_approved); do sleep 30; done
  prev_h=$(snap_hold); prev_main=$(snap_main)
  prev_head=$(snap_head)
  bash "$HERE/questions.sh" poll "$QDIR" "$since"
  save
  look_now=""
fi
ticks=0

# look_board: board Status, every transition. Moves board.sh made are consumed and skipped.
look_board(){
  local cur_s waiting lane ids
  if ! cur_s=$(snap_board) || { [ -z "$cur_s" ] && [ -n "$prev_s" ]; }; then return; fi
  if [ "$(cards "$cur_s")" -lt $((most - 5)) ]; then return; fi
  [ "$(cards "$cur_s")" -gt "$most" ] && most=$(cards "$cur_s")
  printf '%s\n' "$cur_s" | while IFS='|' read -r n st; do
    [ -z "$n" ] && continue
    was=$(printf '%s\n' "$prev_s" | awk -F'|' -v k="$n" '$1==k{print $2}')
    [ "$was" = "$st" ] && continue
    if [ -f "$SELF" ] && grep -qxF "$n|$st" "$SELF"; then
      grep -vxF "$n|$st" "$SELF" > "$SELF.tmp" || true; mv "$SELF.tmp" "$SELF"; continue
    fi
    if [ -z "$was" ]; then echo "BOARD: #$n added as '$st'"; else echo "BOARD: #$n moved $was -> $st"; fi
  done
  prev_s=$cur_s; put board "$prev_s"

  # Level-triggered heartbeat: edge signals can't see work that is only waiting.
  # Every 20 looks, so it comes within the 30 minutes one monitor runs.
  ticks=$((ticks + 1))
  if [ $((ticks % 20)) -eq 0 ]; then
    waiting=""
    for lane in Build Plan Spec; do
      ids=$(printf '%s\n' "$cur_s" | awk -F'|' -v L="$lane" '$2==L{printf "#%s ", $1}')
      [ -n "$ids" ] && waiting="$waiting$lane: $ids"
    done
    [ -n "$waiting" ] && echo "STANDING work, outranks anything newly arrived — $waiting"
  fi
}

while true; do
  if [ -n "$look_now" ]; then look_now=""; else sleep 60; fi
  now=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  from=$(jq -rn --arg s "$since" --argjson o "$OVERLAP" '$s | fromdateiso8601 - $o | todateiso8601') || from=$since

  read_all=yes
  comments issues/comments \
    '"COMMENT on #\(.issue_url | split("/") | last): \(.body | flat | .[0:120])"' || read_all=no
  comments pulls/comments \
    '"REVIEW COMMENT on #\(.pull_request_url | split("/") | last) \(.path): \(.body | flat | .[0:100])"' || read_all=no
  # A tick in Claude's question edits Claude's own comment, which the lines
  # above skip: ANSWER and TWO TICKS lines (#529).
  bash "$HERE/questions.sh" poll "$QDIR" "$now" 2>/dev/null || true

  # A set that was non-empty and is now empty is an outage until proven otherwise.
  if cur=$(snap_approved) && { [ -n "$cur" ] || [ -z "$prev_a" ]; }; then
    comm -13 <(echo "$prev_a") <(echo "$cur") | grep -E '^[0-9]+\|' | cut -d'|' -f1 | sed 's/^/APPROVED by starquake: PR #/' || true
    prev_a=$cur; put approved "$prev_a"
  fi
  if cur=$(snap_hold) && { [ -n "$cur" ] || [ -z "$prev_h" ]; }; then
    comm -13 <(echo "$prev_h") <(echo "$cur") | grep -E '^[0-9]+$' | sed 's/^/HOLD ADDED: #/' || true
    comm -23 <(echo "$prev_h") <(echo "$cur") | grep -E '^[0-9]+$' | sed 's/^/HOLD LIFTED: #/' || true
    prev_h=$cur; put hold "$prev_h"
  fi
  cur=$(snap_main)
  [ "$cur" != "$prev_main" ] && [ "$cur" = "failure" ] && echo "MAIN IS RED: CI failed on main"
  prev_main=$cur; put main "$prev_main"

  # An empty result is an outage, not an empty branch, so only act on a real sha.
  if cur=$(snap_head) && [ -n "$cur" ]; then
    [ "$cur" != "$prev_head" ] && echo "MAIN MOVED to ${cur:0:8}: something merged, reconcile and check it builds"
    prev_head=$cur; put head "$prev_head"
  fi

  look_board

  # A failed comment read keeps `since`, so the next look reads those minutes again.
  if [ "$read_all" = yes ]; then
    since=$now
    # A comment changed before `$from` can't come back: the next look reads from later.
    [ -f "$STATE/seen" ] && awk -F'|' -v c="$from" '$2 >= c' "$STATE/seen" > "$STATE/seen.tmp" &&
      mv "$STATE/seen.tmp" "$STATE/seen"
  fi
  put since "$since"
done
