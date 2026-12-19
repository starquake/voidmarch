#!/usr/bin/env bash
# test-slot.sh: whether test is free for main's :edge, that is whether no open
# PR has the deploy:test label (#482). Prints free=true or free=false, then
# held_by=<the PRs' numbers>. Needs GH_TOKEN with pull-requests: read, and
# GITHUB_REPOSITORY.
set -euo pipefail

# The pulls endpoint reads labels as they are now (`gh pr list --label` asks
# the search index, which lags), and fails without pull-requests: read, where
# the issues endpoint quietly leaves pull requests out (#494).
prs="$(gh api --paginate "repos/${GITHUB_REPOSITORY}/pulls?state=open&per_page=100" \
  --jq '.[] | select(any(.labels[]; .name == "deploy:test")) | .number' | paste -sd ' ' -)"
if [[ -z "$prs" ]]; then
  echo "free=true"
else
  echo "free=false"
fi
echo "held_by=${prs}"
