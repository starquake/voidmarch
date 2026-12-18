#!/usr/bin/env bash
# test-slot.sh: whether test is free for main's :edge, that is whether no open
# PR has the deploy:test label (#482). Prints free=true or free=false, then
# held_by=<the PRs' numbers>. Needs GH_TOKEN and GITHUB_REPOSITORY.
set -euo pipefail

prs="$(gh pr list --repo "$GITHUB_REPOSITORY" --state open --label deploy:test \
  --json number --jq '[.[].number | tostring] | join(" ")')"
if [[ -z "$prs" ]]; then
  echo "free=true"
else
  echo "free=false"
fi
echo "held_by=${prs}"
