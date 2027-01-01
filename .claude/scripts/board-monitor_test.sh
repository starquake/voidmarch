#!/usr/bin/env bash
# board-monitor_test.sh: runs board-monitor.sh against stub gh, date and sleep,
# and checks every line it prints. The stub sleep ends a run by stopping the
# monitor on its Nth call. Runs that share a state folder are two monitors in
# a row, as when the app stops one and the board session starts the next.
set -uo pipefail

# git rebase -x sets GIT_DIR in a worktree; git here must see only this test's repositories (#631).
# shellcheck disable=SC2046 # one variable name per word
unset $(git rev-parse --local-env-vars)

script="$(cd "$(dirname "$0")" && pwd)/board-monitor.sh"
failed=0

fail() {
  echo "FAIL: $*" >&2
  failed=1
}

stub="$(mktemp -d)"
trap 'rm -rf "$stub"' EXIT

# gh answers from files. A REST comment list is <list>.json, holding only the
# comments changed since `since`, as GitHub does, and filtered through --jq.
cat > "$stub/gh" << 'STUB'
#!/usr/bin/env bash
echo "gh $*" >> "$STUB/calls"
jq_expr=""
prev=""
for a in "$@"; do
  [[ "$prev" == --jq ]] && jq_expr="$a"
  prev="$a"
done
case "$*" in
  *projectV2*) cat "$STUB/board" ;;
  *"reviews(states"*) cat "$STUB/approved" ;;
  *"nodes(ids"*) cat "$STUB/nodes.json" ;;
  "issue list"*) cat "$STUB/hold" ;;
  "run list"*) echo success ;;
  *"/commits/main"*)
    # The app stopping the monitor in the middle of a look. gh runs in the
    # subshell of a command substitution, whose parent is the monitor.
    [[ -f "$STUB/stop-at-head" ]] && kill -TERM "$(ps -o ppid= -p "$PPID" | tr -d ' ')"
    cat "$STUB/head"
    ;;
  *"/comments?since="*)
    list=issue_comments
    [[ "$*" == *"/pulls/"* ]] && list=review_comments
    args="$*"
    since="${args#*since=}"
    since="${since%%&*}"
    f="$STUB/$list.json"
    [[ -f "$f" ]] || f="$STUB/empty.json"
    jq --arg s "$since" '[.[] | select(.updated_at >= $s)]' "$f" > "$STUB/reply.json"
    if [[ -n "$jq_expr" ]]; then jq -r "$jq_expr" "$STUB/reply.json"; else cat "$STUB/reply.json"; fi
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
[ "$n" -lt "$(cat "$STUB/sleeps")" ] || kill -TERM "$PPID"
STUB
chmod +x "$stub/gh" "$stub/date" "$stub/sleep"

echo '[]' > "$stub/empty.json"
: > "$stub/approved"
: > "$stub/hold"
echo 1111111111111111111111111111111111111111 > "$stub/head"

# run STATE SLEEPS TIME...: one monitor on the state folder STATE, stopped on
# its SLEEPS-th sleep, reading TIME... from date. Prints what it printed.
run() {
  local state="$1" sleeps="$2"
  shift 2
  printf '%s\n' "$@" > "$stub/times"
  echo "$sleeps" > "$stub/sleeps"
  rm -f "$stub/date.count" "$stub/sleep.count"
  # From the stub folder: board-loop-check.sh counts a monitor run in the repository.
  cd "$stub" && STUB="$stub" PATH="$stub:$PATH" TMPDIR="$stub" BOARD_SELF_SET_FILE="$stub/selfset" \
    BOARD_MONITOR_STATE="$state" bash "$script" 2>&1
}

started="STARTED from the present: no saved state, or it was unreadable or over a day old"

question() {
  printf '%s\n' '<!-- question -->' "**$1** Tick one box." '' \
    '- [x] **Only your own squadron**: at most 3 cards.' \
    '- [ ] **Everyone**: your squadron first.' \
    '- [ ] **Something else**, see my comment.'
}

# 1. A fresh monitor, two minutes. In the first: @starquake comments twice, and
# ticks a box in Claude's question. Each comment comes back in the overlap of
# the next minute, and prints once. The pid file of a monitor that is gone is
# taken over.
printf '%s\n' '526|Your input' '527|Plan' > "$stub/board"
jq -n --arg q "$(question 'Who gets a card?')" '[
  {node_id: "IC_2", issue_url: "https://api.github.com/repos/starquake/voidmarch/issues/526",
   user: {login: "starquake"}, updated_at: "2026-12-23T10:00:20Z", body: "I like it."},
  {node_id: "IC_1", issue_url: "https://api.github.com/repos/starquake/voidmarch/issues/526",
   user: {login: "starquake-bot"}, created_at: "2026-12-23T09:00:00Z",
   updated_at: "2026-12-23T10:00:30Z", body: $q},
  {node_id: "IC_3", issue_url: "https://api.github.com/repos/starquake/voidmarch/issues/527",
   user: {login: "starquake"}, updated_at: "2026-12-23T10:01:30Z", body: "Later."}]' \
  > "$stub/issue_comments.json"
jq -n --arg q "$(question 'Who gets a card?')" '{data: {nodes: [{__typename: "IssueComment", id: "IC_1",
  body: $q, url: "https://example.test/IC_1", editor: {login: "starquake"},
  lastEditedAt: "2026-12-23T10:00:30Z", issue: {number: 526}}]}}' > "$stub/nodes.json"

state="$stub/state"
mkdir -p "$state"
true &
gone=$!
wait "$gone"
echo "$gone" > "$state/pid"
out=$(run "$state" 3 2026-12-23T10:00:00Z 2026-12-23T10:01:00Z 2026-12-23T10:02:00Z)
want="$started
COMMENT on #526: I like it.
COMMENT on #527: Later.
ANSWER on #526: Who gets a card? = Only your own squadron https://example.test/IC_1"
[[ "$out" == "$want" ]] || fail "fresh monitor: got '$out', want '$want'"
if [[ "$(cat "$stub/sleep.count" 2>/dev/null)" != 3 ]]; then
  fail "the monitor stopped before its third minute: $(cat "$stub/calls")"
fi
if ls -d "$stub"/voidmarch-* > /dev/null 2>&1; then
  fail "the monitor left state in the temporary folder: $(ls -d "$stub"/voidmarch-*)"
fi
[[ "$(cat "$state/since" 2>/dev/null)" == 2026-12-23T10:02:00Z ]] ||
  fail "fresh monitor: saved since '$(cat "$state/since" 2>/dev/null)', want its last look"
grep -q '^IC_2|' "$state/seen" || fail "fresh monitor: IC_2 is not in seen: $(cat "$state/seen")"

# 2. Between two monitors: a comment, a tick, an approval, a hold, a merge, a
# card move, and a card move board.sh made. Also a comment the list showed
# late: changed in the minute before the last look, but not in it. The next
# monitor looks at once, prints each event once, and none from before.
jq --arg q "$(question 'Which lane?')" '. + [
  {node_id: "IC_4", issue_url: "https://api.github.com/repos/starquake/voidmarch/issues/530",
   user: {login: "starquake"}, updated_at: "2026-12-23T10:02:40Z", body: "Go."},
  {node_id: "IC_5", issue_url: "https://api.github.com/repos/starquake/voidmarch/issues/531",
   user: {login: "starquake-bot"}, created_at: "2026-12-23T09:30:00Z",
   updated_at: "2026-12-23T10:03:00Z", body: $q},
  {node_id: "IC_7", issue_url: "https://api.github.com/repos/starquake/voidmarch/issues/533",
   user: {login: "starquake"}, updated_at: "2026-12-23T10:01:45Z", body: "Late."}]' "$stub/issue_comments.json" > "$stub/x.json"
mv "$stub/x.json" "$stub/issue_comments.json"
jq --arg q "$(question 'Which lane?')" '.data.nodes += [{__typename: "IssueComment", id: "IC_5",
  body: $q, url: "https://example.test/IC_5", editor: {login: "starquake"},
  lastEditedAt: "2026-12-23T10:03:00Z", issue: {number: 531}}]' "$stub/nodes.json" > "$stub/x.json"
mv "$stub/x.json" "$stub/nodes.json"
jq -n '[{node_id: "PRRC_1", pull_request_url: "https://api.github.com/repos/starquake/voidmarch/pulls/540",
  path: "Makefile", user: {login: "starquake"}, updated_at: "2026-12-23T10:03:10Z", body: "Why?"}]' \
  > "$stub/review_comments.json"
echo '540|2026-12-23T10:03:20Z' > "$stub/approved"
echo 532 > "$stub/hold"
echo 2222222222222222222222222222222222222222 > "$stub/head"
printf '%s\n' '526|Build' '527|Your sign-off' > "$stub/board"
echo '527|Your sign-off' > "$stub/selfset"

out=$(run "$state" 2 2026-12-23T10:05:00Z 2026-12-23T10:05:00Z 2026-12-23T10:06:00Z)
want="COMMENT on #530: Go.
COMMENT on #533: Late.
REVIEW COMMENT on #540 Makefile: Why?
ANSWER on #531: Which lane? = Only your own squadron https://example.test/IC_5
APPROVED by starquake: PR #540
HOLD ADDED: #532
MAIN MOVED to 22222222: something merged, reconcile and check it builds
BOARD: #526 moved Your input -> Build"
[[ "$out" == "$want" ]] || fail "next monitor: got '$out', want '$want'"
[[ -s "$stub/selfset" ]] && fail "next monitor: board.sh's move was not consumed: $(cat "$stub/selfset")"
grep -q '^IC_2|' "$state/seen" && fail "next monitor: IC_2 was not pruned from seen: $(cat "$state/seen")"

# 3. Stopped in the middle of a look, after it printed an approval: the next
# monitor doesn't print it again.
echo '541|2026-12-23T10:06:30Z' >> "$stub/approved"
touch "$stub/stop-at-head"
out=$(run "$state" 9 2026-12-23T10:07:00Z 2026-12-23T10:07:00Z)
rm "$stub/stop-at-head"
[[ -e "$stub/sleep.count" ]] && fail "stopped in a look: it slept before its first look"
[[ "$out" == "APPROVED by starquake: PR #541" ]] || fail "stopped in a look: got '$out', want the approval"
out=$(run "$state" 2 2026-12-23T10:08:00Z 2026-12-23T10:08:00Z 2026-12-23T10:09:00Z)
[[ -z "$out" ]] || fail "after a stop in a look: got '$out', want nothing"

# 4. After more than a day, a new monitor starts from the present: nothing
# from the stop is reported.
jq '. + [{node_id: "IC_6", issue_url: "https://api.github.com/repos/starquake/voidmarch/issues/526",
  user: {login: "starquake"}, updated_at: "2026-12-24T09:00:00Z", body: "Old news."}]' \
  "$stub/issue_comments.json" > "$stub/x.json"
mv "$stub/x.json" "$stub/issue_comments.json"
echo '542|2026-12-24T09:00:00Z' >> "$stub/approved"
printf '%s\n' '526|Your test' '527|Your sign-off' > "$stub/board"
out=$(run "$state" 3 2026-12-24T10:20:00Z 2026-12-24T10:21:00Z 2026-12-24T10:22:00Z)
[[ "$out" == "$started" ]] || fail "stale state: got '$out', want '$started'"
[[ "$(cat "$state/since" 2>/dev/null)" == 2026-12-24T10:22:00Z ]] ||
  fail "stale state: saved since '$(cat "$state/since" 2>/dev/null)', want its last look"

# 5. A state that can't be read is the same as none.
echo garbage > "$state/since"
printf '%s\n' '526|Done' '527|Your sign-off' > "$stub/board"
out=$(run "$state" 2 2026-12-24T10:23:00Z 2026-12-24T10:24:00Z)
[[ "$out" == "$started" ]] || fail "unreadable state: got '$out', want '$started'"

# 6. Work waiting in Build gives one STANDING line in 20 looks, so it fits in
# the 30 minutes the app gives one monitor.
echo '[]' > "$stub/issue_comments.json"
echo '[]' > "$stub/review_comments.json"
echo '526|Build' > "$stub/board"
times=()
for m in $(seq 0 22); do times+=("$(printf '2026-12-25T10:%02d:00Z' "$m")"); done
out=$(run "$stub/state2" 22 "${times[@]}")
want="$started
STANDING work, outranks anything newly arrived — Build: #526 "
[[ "$out" == "$want" ]] || fail "21 looks: got '$out', want '$want'"

# 7. A state folder that another monitor holds: the new one says so, and stops.
mkdir -p "$stub/fake"
printf '%s\n' 'while :; do /bin/sleep 1; done' > "$stub/fake/board-monitor.sh"
bash "$stub/fake/board-monitor.sh" &
other=$!
echo "$other" > "$stub/state2/pid"
out=$(run "$stub/state2" 2 2026-12-25T11:00:00Z 2026-12-25T11:01:00Z)
code=$?
kill "$other"
wait "$other" 2> /dev/null
want="MONITOR ALREADY RUNNING: pid $other keeps $stub/state2, so this one stops"
[[ "$out" == "$want" && "$code" -ne 0 ]] || fail "a held state folder: got '$out' (exit $code), want '$want'"
[[ "$(cat "$stub/state2/pid")" == "$other" ]] || fail "a held state folder: the pid file changed"

if [[ "$failed" -ne 0 ]]; then
  exit 1
fi
echo "board-monitor_test.sh: ok"
