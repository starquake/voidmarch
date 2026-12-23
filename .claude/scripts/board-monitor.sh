#!/usr/bin/env bash
# board-monitor.sh: the board loop's persistent monitor (work-the-board, Loop
# form). It polls GitHub every minute and prints one line per event that a
# board pass acts on; a quiet minute prints nothing.
#
# Start it from inside the Voidmarch checkout or one of its worktrees:
# board-loop-check.sh finds it by this file name and by the folder it runs in.
#
#   bash .claude/scripts/board-monitor.sh
# pipefail is LOAD-BEARING: every snapshot ends in `| sort`, and without it a
# failed `gh` returns 0 with no output, so every guard silently passes.
set -o pipefail
R=starquake/voidmarch
since=$(date -u +%Y-%m-%dT%H:%M:%SZ)
SELF="${BOARD_SELF_SET_FILE:-${TMPDIR:-/tmp}/voidmarch-board-selfset}"
HERE="$(cd "$(dirname "$0")" && pwd)"
# questions.sh keeps the question comments still waiting for a minute's quiet here.
QDIR=$(mktemp -d "${TMPDIR:-/tmp}/voidmarch-questions.XXXXXX")
# The EXIT trap removes QDIR on any exit, TERM included. No TERM trap: bash
# would run it only after the current `sleep 60` or `gh` call, so a stop would lag.
trap 'rm -rf "$QDIR"' EXIT
trap 'exit 130' INT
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

# Guard the initialisation too: a failed first call would start from a lie.
# An empty board is not a failure, so wait only on the call itself. A paged
# read can also come back short without failing (#295): count the cards, start
# from the larger of two reads, and skip any later read well under the most seen.
cards(){ printf '%s\n' "$1" | grep -c '|'; }
until prev_s=$(snap_board) && again=$(snap_board); do sleep 30; done
[ "$(cards "$again")" -gt "$(cards "$prev_s")" ] && prev_s=$again
most=$(cards "$prev_s")
# A failed first read would report every standing approval as new.
until prev_a=$(snap_approved); do sleep 30; done
prev_h=$(snap_hold); prev_main=$(snap_main)
prev_head=$(snap_head); ticks=0
bash "$HERE/questions.sh" poll "$QDIR" "$since"
while true; do
  sleep 60
  now=$(date -u +%Y-%m-%dT%H:%M:%SZ)

  # Claude's own: by starquake-bot, or posted through starquake with the robot line before the bot.
  MINE='def mine: .user.login == "starquake-bot" or (.user.login == "starquake"
    and .created_at < "2026-11-27T21:00:00Z" and (.body | startswith("> 🤖")));'
  gh api "repos/$R/issues/comments?since=$since&per_page=30" \
    --jq "$MINE"'.[] | select(mine | not)
          | "COMMENT on #\(.issue_url | split("/") | last): \(.body | gsub("\n"; " ") | .[0:120])"' 2>/dev/null || true
  gh api "repos/$R/pulls/comments?since=$since&per_page=30" \
    --jq "$MINE"'.[] | select(mine | not)
          | "REVIEW COMMENT on #\(.pull_request_url | split("/") | last) \(.path): \(.body | gsub("\n"; " ") | .[0:100])"' 2>/dev/null || true
  # A tick in Claude's question edits Claude's own comment, which the lines
  # above skip: ANSWER and TWO TICKS lines (#529).
  bash "$HERE/questions.sh" poll "$QDIR" "$now" 2>/dev/null || true

  # A set that was non-empty and is now empty is an outage until proven otherwise.
  if cur=$(snap_approved) && { [ -n "$cur" ] || [ -z "$prev_a" ]; }; then
    comm -13 <(echo "$prev_a") <(echo "$cur") | grep -E '^[0-9]+\|' | cut -d'|' -f1 | sed 's/^/APPROVED by starquake: PR #/' || true
    prev_a=$cur
  fi
  if cur=$(snap_hold) && { [ -n "$cur" ] || [ -z "$prev_h" ]; }; then
    comm -13 <(echo "$prev_h") <(echo "$cur") | grep -E '^[0-9]+$' | sed 's/^/HOLD ADDED: #/' || true
    comm -23 <(echo "$prev_h") <(echo "$cur") | grep -E '^[0-9]+$' | sed 's/^/HOLD LIFTED: #/' || true
    prev_h=$cur
  fi
  cur=$(snap_main)
  [ "$cur" != "$prev_main" ] && [ "$cur" = "failure" ] && echo "MAIN IS RED: CI failed on main"
  prev_main=$cur

  # An empty result is an outage, not an empty branch, so only act on a real sha.
  if cur=$(snap_head) && [ -n "$cur" ]; then
    [ "$cur" != "$prev_head" ] && echo "MAIN MOVED to ${cur:0:8}: something merged, reconcile and check it builds"
    prev_head=$cur
  fi

  # Board Status, every transition. Moves board.sh made are consumed and skipped.
  if ! cur_s=$(snap_board) || { [ -z "$cur_s" ] && [ -n "$prev_s" ]; }; then since=$now; continue; fi
  if [ "$(cards "$cur_s")" -lt $((most - 5)) ]; then since=$now; continue; fi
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
  prev_s=$cur_s

  # Level-triggered heartbeat: edge signals can't see work that is only waiting.
  ticks=$((ticks + 1))
  if [ $((ticks % 30)) -eq 0 ]; then
    waiting=""
    for lane in Build Plan Spec; do
      ids=$(printf '%s\n' "$cur_s" | awk -F'|' -v L="$lane" '$2==L{printf "#%s ", $1}')
      [ -n "$ids" ] && waiting="$waiting$lane: $ids"
    done
    [ -n "$waiting" ] && echo "STANDING work, outranks anything newly arrived — $waiting"
  fi
  since=$now
done
