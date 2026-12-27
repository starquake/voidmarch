#!/usr/bin/env bash
# rule-sizes.sh [ROOT]: fails when CLAUDE.md or a skill under ROOT (the
# current folder by default) is over its size limit (#554). Every session
# reads these files, so each byte costs something each time. The limits are
# here: a pull request may raise one, in the open, with the reason in its body.
set -euo pipefail

claude_limit=35000
skill_limit=30000

root="${1:-.}"
over=0

# check FILE LIMIT: prints and counts FILE when it is over LIMIT bytes.
check() {
  local file="$1" limit="$2" size
  size=$(wc -c < "$root/$file" | tr -d ' ')
  if ((size > limit)); then
    echo "$file is $size bytes, over its limit of $limit."
    over=1
  fi
}

if [[ ! -f "$root/CLAUDE.md" ]]; then
  echo "CHECK FAILED: no CLAUDE.md in $root" >&2
  exit 2
fi
check CLAUDE.md "$claude_limit"
for skill in "$root"/.claude/skills/*/SKILL.md; do
  [[ -f "$skill" ]] || continue
  check "${skill#"$root"/}" "$skill_limit"
done

if ((over)); then
  echo "Move the steps for one kind of work to the skill that does it, and old"
  echo "cases to docs/workflow-history.md. A pull request may raise a limit in"
  echo ".claude/scripts/rule-sizes.sh, in the open, with the reason in its body."
  exit 1
fi
echo "rule sizes: ok"
