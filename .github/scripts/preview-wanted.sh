#!/usr/bin/env bash
# preview-wanted.sh NUMBER: whether pull request NUMBER gets a preview (#537).
# Reads the names of the files it changes, one per line on standard input (a
# renamed file under both names), and prints wanted=true or wanted=false.
# Only a change to what is in the game's image has something to try: the
# Dockerfile builds it from go.mod, go.sum, VERSION, cmd/ and internal/ (the
# client's committed bundle included) and adds THIRD-PARTY.md. And only
# 100 to 9999 have a name in the server's Caddy site.
set -euo pipefail

if [[ $# -ne 1 ]]; then
  echo "usage: preview-wanted.sh NUMBER < changed-files" >&2
  exit 2
fi
wanted=false
# Reads every line, so the command writing them never meets a closed pipe.
while IFS= read -r f; do
  case "$f" in
    Dockerfile | .dockerignore | go.mod | go.sum | VERSION | THIRD-PARTY.md | cmd/* | internal/*) wanted=true ;;
  esac
done
[[ "$1" =~ ^[1-9][0-9]{2,3}$ ]] || wanted=false
echo "wanted=${wanted}"
