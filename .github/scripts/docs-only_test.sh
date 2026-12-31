#!/usr/bin/env bash
# docs-only_test.sh: checks which changes count as docs-only (#619).
set -uo pipefail

script="$(cd "$(dirname "$0")" && pwd)/docs-only.sh"
failed=0

# expect WANT EVENT FILE...: docs-only.sh prints docs_only=WANT.
expect() {
  local want="$1" event="$2" got
  shift 2
  got="$(printf '%s\n' "$@" | bash "$script" "$event" 2> /dev/null)"
  if [[ "$got" != "docs_only=$want" ]]; then
    echo "FAIL: $event changing $*: got '$got', want docs_only=$want" >&2
    failed=1
  fi
}

expect true pull_request docs/design.md
expect true pull_request docs/mockups/619/a.png
expect true pull_request .claude/skills/merge-pr/SKILL.md
expect true pull_request .claude/scripts/board.sh
expect true pull_request README.md
expect true pull_request CLAUDE.md
expect true pull_request docs/design.md .claude/skills/build-slice/SKILL.md CLAUDE.md README.md
expect true push docs/design.md
expect true local docs/design.md
# THIRD-PARTY.md is in the image and has a check of its own.
expect false pull_request THIRD-PARTY.md
expect false pull_request docs/design.md THIRD-PARTY.md
# A .md file below the top folder may be in the image, like the assets' license.
expect false pull_request internal/web/static/assets/LICENSE.md
expect false pull_request deployments/README.md
expect false pull_request frontend/README.md
# A file moved from internal/ to docs/ comes under both names.
expect false pull_request internal/game/notes.md docs/notes.md
# Anything else runs everything, workflows, deploy files and the Makefile included.
expect false pull_request internal/game/hub.go
expect false pull_request docs/design.md internal/game/hub.go
expect false pull_request .claude/skills/x/SKILL.md frontend/src/main.ts
expect false pull_request .github/workflows/ci.yml
expect false pull_request .github/scripts/docs-only.sh
expect false pull_request deployments/podman/deploy.sh
expect false pull_request Makefile
expect false pull_request LICENSE
expect false pull_request README.txt
expect false pull_request docs
expect false pull_request .claude
# A name only matches whole.
expect false pull_request x/docs/design.md
expect false pull_request docsy/a.md
expect false pull_request .claudex/a.md
# git quotes an unusual name; it runs everything rather than guess.
expect false pull_request '"docs/caf\303\251.md"'
# A blank line, alone or among docs, runs everything.
expect false pull_request ""
expect false pull_request
expect false pull_request docs/design.md ""
# So does an empty list: no line at all.
if [[ "$(bash "$script" pull_request < /dev/null 2> /dev/null)" != docs_only=false ]]; then
  echo "FAIL: pull_request changing no file at all: want docs_only=false" >&2
  failed=1
fi
# Only a pull request, a push and the local gate may skip: the daily run, a run
# started by hand and anything unknown run everything.
expect false schedule docs/design.md
expect false workflow_dispatch docs/design.md
expect false pull_request_target docs/design.md
expect false "" docs/design.md

if bash "$script" > /dev/null 2>&1 < /dev/null; then
  echo "FAIL: docs-only.sh ran without an event" >&2
  failed=1
fi

if [[ "$failed" -ne 0 ]]; then
  exit 1
fi
echo "docs-only.sh: ok"
