#!/usr/bin/env bash
# board-sent.sh: the list of what the board session told the Assistant
# session, so nothing is sent twice (#613).
#
#   board-sent.sh new < LINES   print the lines whose key was not sent yet
#   board-sent.sh add < LINES   record the keys of LINES as sent
#
# Never pipe `board.sh waiting` into it: a failed read would look like
# nothing new. Save the list first, and go on only when that succeeded:
#
#   board.sh waiting --keys > waiting && board-sent.sh new < waiting > news
#
# A line is KEY<TAB>TEXT, as `board.sh waiting --keys` prints it. Its key
# changes with a new commit or a new comment, which makes the item new again.
# `new` records nothing: run `add` with the lines a message carried, only
# once it was delivered. A line with no key fails the run, with no output.
#
# The list is `board-sent` in the .git folder of the main checkout, which
# every worktree shares, as board-loop-check.sh keeps its records. It works
# on the repository it lives in, or on BOARD_REPO when that is set. It keeps
# the last 1000 keys.
set -euo pipefail

usage() {
  echo "usage: board-sent.sh new|add < LINES" >&2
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

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
cat > "$tmp/in"
if ! awk -F'\t' 'NF < 2 || $1 == "" { bad = 1 } END { exit bad }' "$tmp/in"; then
  echo "board-sent: a line has no key; want KEY<TAB>TEXT, as board.sh waiting --keys prints" >&2
  exit 1
fi
[ -e "$list" ] || : > "$list"

case "$1" in
  new)
    awk -F'\t' -v list="$list" '
      BEGIN { while ((getline key < list) > 0) sent[key] = 1 }
      !($1 in sent)' "$tmp/in"
    ;;
  add)
    cut -f1 "$tmp/in" >> "$list"
    tail -n 1000 "$list" > "$tmp/list"
    mv "$tmp/list" "$list"
    ;;
esac
