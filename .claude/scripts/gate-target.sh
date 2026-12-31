#!/usr/bin/env bash
# gate-target.sh: prints the make target the local gate runs (#619):
# test-scripts when every file changed since origin/main is docs, by
# .github/scripts/docs-only.sh, and otherwise check. The changes are the
# working tree's against its merge base with origin/main, untracked files
# included, so an edit not yet committed counts. Anything that fails prints check.
set -uo pipefail

docs_only="$(cd "$(dirname "$0")/../../.github/scripts" && pwd)/docs-only.sh"
target=check
if base="$(git merge-base origin/main HEAD)" &&
  changed="$(git diff --name-only --no-renames "$base")" &&
  untracked="$(git ls-files --others --exclude-standard)"; then
  verdict="$(printf '%s\n%s\n' "$changed" "$untracked" | grep -v '^$' | bash "$docs_only" local)"
  if [[ "$verdict" == docs_only=true ]]; then
    target=test-scripts
  fi
fi
echo "$target"
