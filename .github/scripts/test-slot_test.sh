#!/usr/bin/env bash
# test-slot_test.sh: runs test-slot.sh against a stub gh that answers with the
# JSON GitHub's pulls endpoint would give, run through the script's --jq.
set -uo pipefail

script="$(cd "$(dirname "$0")" && pwd)/test-slot.sh"
failed=0

# pr NUMBER [LABEL...]: an open pull request with those labels.
pr() {
  local n="$1" labels=""
  shift
  for l in "$@"; do labels="${labels:+$labels,}{\"name\":\"$l\"}"; done
  printf '{"number":%s,"labels":[%s]}' "$n" "$labels"
}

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
  if ! grep -q -- "api --paginate repos/starquake/voidmarch/pulls?state=open&per_page=100" "$stub/calls"; then
    echo "FAIL: gh was not asked for every open pull request: $(cat "$stub/calls")" >&2
    failed=1
  fi
  rm -rf "$stub"
}

expect "[]" $'free=true\nheld_by='
expect "[$(pr 459)]" $'free=true\nheld_by='
expect "[$(pr 459 hold dependencies)]" $'free=true\nheld_by='
expect "[$(pr 460 deploy:test)]" $'free=false\nheld_by=460'
expect "[$(pr 460 hold deploy:test)]" $'free=false\nheld_by=460'
expect "[$(pr 460 deploy:test),$(pr 463 deploy:test)]" $'free=false\nheld_by=460 463'
expect "[$(pr 459 hold),$(pr 473 deploy:test)]" $'free=false\nheld_by=473'
# --paginate runs the filter on each page.
expect "[$(pr 460 deploy:test),$(pr 459)][$(pr 463 deploy:test)]" $'free=false\nheld_by=460 463'
# A failed read must never look like a free slot.
expect "ERROR" "error"

if [[ "$failed" -ne 0 ]]; then
  exit 1
fi
echo "test-slot.sh: ok"
