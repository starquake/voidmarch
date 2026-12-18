#!/usr/bin/env bash
# test-slot_test.sh: runs test-slot.sh against a stub gh and checks its answer.
set -uo pipefail

script="$(cd "$(dirname "$0")" && pwd)/test-slot.sh"
failed=0

# expect ANSWER WANT: a stub gh that prints ANSWER for `pr list` (ERROR makes
# it fail), then test-slot.sh's output must be WANT, or "error" if it failed.
expect() {
  local stub got
  stub="$(mktemp -d)"
  cat > "$stub/gh" <<STUB
#!/bin/sh
echo "gh \$*" >> "$stub/calls"
[ "$1" != ERROR ] || exit 1
printf '%s\n' "$1"
STUB
  chmod +x "$stub/gh"
  if ! got="$(PATH="$stub:$PATH" GITHUB_REPOSITORY=starquake/voidmarch "$script" 2>/dev/null)"; then
    got="error"
  fi
  if [[ "$got" != "$2" ]]; then
    echo "FAIL: with gh answering '$1': got '${got}', want '$2'" >&2
    failed=1
  fi
  if ! grep -q -- "pr list --repo starquake/voidmarch --state open --label deploy:test" "$stub/calls"; then
    echo "FAIL: gh was not asked for the open deploy:test PRs: $(cat "$stub/calls")" >&2
    failed=1
  fi
  rm -rf "$stub"
}

expect "" $'free=true\nheld_by='
expect "460" $'free=false\nheld_by=460'
expect "460 463" $'free=false\nheld_by=460 463'
expect "ERROR" "error"

if [[ "$failed" -ne 0 ]]; then
  exit 1
fi
echo "test-slot.sh: ok"
