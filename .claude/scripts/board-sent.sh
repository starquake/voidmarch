#!/usr/bin/env bash
# board-sent.sh: the list of what the board session told the Assistant
# session, so nothing is sent twice (#613).
#
#   board-sent.sh new < LINES   print the lines whose key was not sent yet,
#                               and keep them until `add`
#   board-sent.sh add           record the lines the last `new` printed as sent
#
# Feed `new` only after `board.sh waiting` succeeded. Never pipe `board.sh
# waiting` straight into it: a failed read would look like nothing new.
#
#   w=$(bash board.sh waiting --keys) && printf '%s\n' "$w" | bash board-sent.sh new
#
# Run `add` only once the message with those lines was delivered. It reads
# nothing on its input. Each `new` first removes the lines kept before, so a
# message that failed is sent again on the next pass.
#
# A line is KEY<TAB>TEXT, as `board.sh waiting --keys` prints it, and an
# empty line is skipped. A key changes with a new commit or a new comment,
# which makes the item new again. A line with no key fails the run, with no
# output and nothing kept.
#
# The list is `board-sent`, and the kept lines `board-sent.pending`, in the
# .git folder of the main checkout, which every worktree shares, as
# board-loop-check.sh keeps its records. It works on the repository it lives
# in, or on BOARD_REPO when that is set. The list keeps the last 1000 keys.
set -euo pipefail

usage() {
  echo "usage: board-sent.sh new < LINES | board-sent.sh add" >&2
  exit 2
}

[ $# -eq 1 ] || usage
case "$1" in
  new | add) ;;
  *) usage ;;
esac

repo="${BOARD_REPO:-$(cd "$(dirname "$0")" && pwd -P)}"
if ! dir=$(git -C "$repo" rev-parse --path-format=absolute --git-common-dir 2> /dev/null); then
  echo "board-sent: $repo is not inside a git checkout" >&2
  exit 1
fi
list="$dir/board-sent"
pending="$dir/board-sent.pending"

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

case "$1" in
  new)
    # First, so a new that fails leaves nothing for add to record.
    rm -f "$pending"
    grep -v '^$' > "$tmp/in" || true
    if ! awk -F'\t' 'NF < 2 || $1 == "" { bad = 1 } END { exit bad }' "$tmp/in"; then
      echo "board-sent: a line has no key; want KEY<TAB>TEXT, as board.sh waiting --keys prints" >&2
      exit 1
    fi
    [ -e "$list" ] || : > "$list"
    awk -F'\t' -v list="$list" '
      BEGIN { while ((getline key < list) > 0) sent[key] = 1 }
      !($1 in sent)' "$tmp/in" > "$tmp/new"
    cp "$tmp/new" "$pending.tmp"
    mv "$pending.tmp" "$pending"
    cat "$tmp/new"
    ;;
  add)
    [ -s "$pending" ] || { rm -f "$pending"; exit 0; }
    cut -f1 "$pending" >> "$list"
    tail -n 1000 "$list" > "$tmp/list"
    mv "$tmp/list" "$list"
    rm -f "$pending"
    ;;
esac
