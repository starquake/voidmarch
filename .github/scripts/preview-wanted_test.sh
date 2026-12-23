#!/usr/bin/env bash
# preview-wanted_test.sh: checks which changes get a preview.
set -uo pipefail

script="$(cd "$(dirname "$0")" && pwd)/preview-wanted.sh"
failed=0

# expect WANT NUMBER FILE...: preview-wanted.sh prints wanted=WANT.
expect() {
  local want="$1" n="$2" got
  shift 2
  got="$(printf '%s\n' "$@" | bash "$script" "$n")"
  if [[ "$got" != "wanted=$want" ]]; then
    echo "FAIL: pull request $n changing $*: got '$got', want wanted=$want" >&2
    failed=1
  fi
}

expect true 534 internal/game/hub.go
expect true 534 docs/design.md internal/web/static/js/main.js
expect true 534 cmd/voidmarch/main.go
expect true 534 go.mod
expect true 534 go.sum
expect true 534 VERSION
expect true 534 THIRD-PARTY.md
expect true 534 Dockerfile
expect true 534 .dockerignore
expect true 1234 internal/sim/tuning.go
expect true 9999 internal/sim/tuning.go
# Docs, skills, workflows, deploy scripts, tests and the client's sources
# (its bundle under internal/ moves with them) are not in the image.
expect false 534 docs/design.md README.md CLAUDE.md
expect false 534 .claude/skills/merge-pr/SKILL.md
expect false 534 .github/workflows/deploy.yml
expect false 534 deployments/podman/deploy.sh
expect false 534 frontend/src/main.ts frontend/e2e/boot.spec.ts
expect false 534 test/integration/server_test.go
expect false 534 tools/go.mod Makefile
expect false 534 ""
expect false 534
# A name only matches whole: these are not in the image either.
expect false 534 docs/internal/x.md
expect false 534 "frontend/go.mod" "x/cmd/y"
expect false 534 "Dockerfile.dev"
# Outside 100 to 9999, the server's Caddy site has no name for it.
expect false 99 internal/game/hub.go
expect false 10000 internal/game/hub.go
expect false 0534 internal/game/hub.go
expect false "534;true" internal/game/hub.go

if bash "$script" > /dev/null 2>&1 < /dev/null; then
  echo "FAIL: preview-wanted.sh ran without a number" >&2
  failed=1
fi

if [[ "$failed" -ne 0 ]]; then
  exit 1
fi
echo "preview-wanted.sh: ok"
