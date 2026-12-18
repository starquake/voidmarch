#!/usr/bin/env bash
# test-slot_test.sh: runs test-slot.sh against a stub gh that answers with the
# JSON GitHub's issues endpoint would give, run through the script's --jq.
set -uo pipefail

script="$(cd "$(dirname "$0")" && pwd)/test-slot.sh"
failed=0

pr() { printf '{"number":%s,"pull_request":{}}' "$1"; }
issue() { printf '{"number":%s}' "$1"; }

# expect JSON WANT: test-slot.sh's output must be WANT, or "error" if it fails,
# with gh answering JSON (ERROR makes gh fail).
expect() {
  local stub got
  stub="$(mktemp -d)"
  printf '%s' "$1" > "$stub/answer"
  cat > "$stub/gh" <<STUB
#!/usr/bin/env bash
echo "gh \$*" >> "$stub/calls"
[ "\$(cat "$stub/answer")" != ERROR ] || exit 1
filter=""
while [ \$# -gt 0 ]; do
  if [ "\$1" = --jq ]; then filter="\$2"; fi
  shift
done
jq -r "\$filter" "$stub/answer"
STUB
  chmod +x "$stub/gh"
  if ! got="$(PATH="$stub:$PATH" GITHUB_REPOSITORY=starquake/voidmarch "$script" 2>/dev/null)"; then
    got="error"
  fi
  if [[ "$got" != "$2" ]]; then
    echo "FAIL: with gh answering '$1': got '${got}', want '$2'" >&2
    failed=1
  fi
  if ! grep -q -- "api repos/starquake/voidmarch/issues?state=open&labels=deploy:test" "$stub/calls"; then
    echo "FAIL: gh was not asked for the open deploy:test issues: $(cat "$stub/calls")" >&2
    failed=1
  fi
  rm -rf "$stub"
}

expect "[]" $'free=true\nheld_by='
expect "[$(pr 460)]" $'free=false\nheld_by=460'
expect "[$(pr 460),$(pr 463)]" $'free=false\nheld_by=460 463'
expect "[$(issue 12)]" $'free=true\nheld_by='
expect "[$(issue 12),$(pr 473)]" $'free=false\nheld_by=473'
expect "ERROR" "error"

if [[ "$failed" -ne 0 ]]; then
  exit 1
fi
echo "test-slot.sh: ok"
