#!/usr/bin/env bash
# docs-only.sh EVENT: whether a change is docs-only, so CI and the local gate
# can skip the game's tests and builds (#619). Reads the names of the changed
# files, one per line on standard input (a renamed file under both names), and
# prints docs_only=true or docs_only=false, with the reason on standard error.
# Docs-only means at least one file, and every one in docs/ or .claude/ or a
# .md file in the top folder other than THIRD-PARTY.md, which is in the image.
# Only a pull request, a push and the local gate may skip; any other EVENT, an
# empty list or a blank line runs everything.
set -euo pipefail

if [[ $# -ne 1 ]]; then
  echo "usage: docs-only.sh EVENT < changed-files" >&2
  exit 2
fi
docs_only=true
reason=""
count=0
# Reads every line, so the command writing them never meets a closed pipe.
while IFS= read -r f; do
  count=$((count + 1))
  [[ "$docs_only" == true ]] || continue
  case "$f" in
    docs/* | .claude/*) ;;
    THIRD-PARTY.md | */*) docs_only=false reason="$f is not docs" ;;
    *.md) ;;
    *) docs_only=false reason="'$f' is not docs" ;;
  esac
done
if [[ "$count" -eq 0 ]]; then
  docs_only=false reason="the list of changed files is empty"
fi
case "$1" in
  pull_request | push | local) ;;
  *) docs_only=false reason="the event is '$1'" ;;
esac
if [[ "$docs_only" == true ]]; then
  echo "docs-only.sh: docs-only, $count changed files" >&2
else
  echo "docs-only.sh: runs everything: $reason" >&2
fi
echo "docs_only=${docs_only}"
