#!/usr/bin/env bash
# test-slot.sh: whether test is free for main's :edge, that is whether no open
# PR has the deploy:test label (#482). Prints free=true or free=false, then
# held_by=<the PRs' numbers>. Needs GH_TOKEN and GITHUB_REPOSITORY.
set -euo pipefail

# The issues endpoint reads labels as they are now; `gh pr list --label` asks
# the search index, which can lag behind a label that just came off.
prs="$(gh api "repos/${GITHUB_REPOSITORY}/issues?state=open&labels=deploy:test&per_page=100" \
  --jq '[.[] | select(.pull_request) | .number | tostring] | join(" ")')"
if [[ -z "$prs" ]]; then
  echo "free=true"
else
  echo "free=false"
fi
echo "held_by=${prs}"
