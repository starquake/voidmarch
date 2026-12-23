#!/usr/bin/env bash
# board-monitor_test.sh: runs board-monitor.sh for two minutes against stub
# gh, date and sleep, and checks every line it prints. The stub sleep ends the
# run by stopping the monitor on its third call.
set -uo pipefail

script="$(cd "$(dirname "$0")" && pwd)/board-monitor.sh"
failed=0

fail() {
  echo "FAIL: $*" >&2
  failed=1
}

stub="$(mktemp -d)"
trap 'rm -rf "$stub"' EXIT

# gh answers from files: a REST comment list from <list>.<since>.json (empty
# when missing), filtered through --jq as gh does.
cat > "$stub/gh" << 'STUB'
#!/usr/bin/env bash
echo "gh $*" >> "$STUB/calls"
jq_expr=""
prev=""
for a in "$@"; do
  [[ "$prev" == --jq ]] && jq_expr="$a"
  prev="$a"
done
reply() {
  if [[ -n "$jq_expr" ]]; then jq -r "$jq_expr" "$1"; else cat "$1"; fi
}
case "$*" in
  *projectV2*) echo "526|Your input" ;;
  *"reviews(states"*) ;;
  *"nodes(ids"*) cat "$STUB/nodes.json" ;;
  "issue list"*) ;;
  "run list"*) echo success ;;
  *"/commits/main"*) echo 1111111111111111111111111111111111111111 ;;
  *"/comments?since="*)
    list=issue_comments
    [[ "$*" == *"/pulls/"* ]] && list=review_comments
    args="$*"
    since="${args#*since=}"
    since="${since%%&*}"
    f="$STUB/$list.$since.json"
    [[ -f "$f" ]] || f="$STUB/empty.json"
    reply "$f"
    ;;
  *) exit 1 ;;
esac
STUB

# date gives the next time from $STUB/times on each call.
cat > "$stub/date" << 'STUB'
#!/bin/sh
n=$(cat "$STUB/date.count" 2>/dev/null || echo 0)
n=$((n + 1))
echo "$n" > "$STUB/date.count"
sed -n "${n}p" "$STUB/times"
STUB

cat > "$stub/sleep" << 'STUB'
#!/bin/sh
n=$(cat "$STUB/sleep.count" 2>/dev/null || echo 0)
n=$((n + 1))
echo "$n" > "$STUB/sleep.count"
[ "$n" -lt 3 ] || kill -TERM "$PPID"
STUB
chmod +x "$stub/gh" "$stub/date" "$stub/sleep"

printf '%s\n' 2026-12-23T10:00:00Z 2026-12-23T10:01:00Z 2026-12-23T10:02:00Z 2026-12-23T10:03:00Z > "$stub/times"
echo '[]' > "$stub/empty.json"

question=$(printf '%s\n' '<!-- question -->' '**Who gets a card?** Tick one box.' '' \
  '- [x] **Only your own squadron**: at most 3 cards.' \
  '- [ ] **Everyone**: your squadron first.' \
  '- [ ] **Something else**, see my comment.')
# In the first minute: @starquake comments, and ticks a box in Claude's question.
jq -n --arg q "$question" '[
  {node_id: "IC_2", issue_url: "https://api.github.com/repos/starquake/voidmarch/issues/526",
   user: {login: "starquake"}, created_at: "2026-12-23T10:00:20Z", body: "I like it."},
  {node_id: "IC_1", issue_url: "https://api.github.com/repos/starquake/voidmarch/issues/526",
   user: {login: "starquake-bot"}, created_at: "2026-12-23T09:00:00Z", body: $q}]' \
  > "$stub/issue_comments.2026-12-23T10:00:00Z.json"
jq -n --arg q "$question" '{data: {nodes: [{__typename: "IssueComment", id: "IC_1", body: $q,
  url: "https://example.test/IC_1", editor: {login: "starquake"},
  lastEditedAt: "2026-12-23T10:00:30Z", issue: {number: 526}}]}}' > "$stub/nodes.json"

# From the stub folder: board-loop-check.sh counts a monitor run in the repository.
out=$(cd "$stub" && STUB="$stub" PATH="$stub:$PATH" TMPDIR="$stub" BOARD_SELF_SET_FILE="$stub/selfset" \
  bash "$script" 2>&1)
want="COMMENT on #526: I like it.
ANSWER on #526: Who gets a card? = Only your own squadron https://example.test/IC_1"
if [[ "$out" != "$want" ]]; then
  fail "two minutes: got '$out', want '$want'"
fi
if ls -d "$stub"/voidmarch-questions.* > /dev/null 2>&1; then
  fail "the monitor left its question state behind: $(ls -d "$stub"/voidmarch-questions.*)"
fi
if [[ "$(cat "$stub/sleep.count" 2>/dev/null)" != 3 ]]; then
  fail "the monitor stopped before its third minute: $(cat "$stub/calls")"
fi

if [[ "$failed" -ne 0 ]]; then
  exit 1
fi
echo "board-monitor_test.sh: ok"
