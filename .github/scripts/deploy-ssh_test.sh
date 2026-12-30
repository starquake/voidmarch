#!/usr/bin/env bash
# deploy-ssh_test.sh: runs deploy-ssh.sh against a stub ssh, which logs the
# command each call would run on the server, and checks what it refuses.
set -uo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
image="ghcr.io/starquake/voidmarch@sha256:$(printf '%064d' 0)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/bin" "$work/upload"
touch "$work/upload/deploy.sh"
# The stub reads the upload from its standard input, then logs the remote command.
cat > "$work/bin/ssh" <<'STUB'
#!/bin/sh
cat > /dev/null
for last; do :; done
printf '%s\n' "$last" >> "$CALLS"
STUB
chmod +x "$work/bin/ssh"
failed=0

fail() {
  echo "FAIL: $*" >&2
  failed=1
}

# run VAR=value...: deploy-ssh.sh with a valid setting, changed by the arguments.
run() {
  : > "$work/calls"
  env -i PATH="$work/bin:$PATH" CALLS="$work/calls" RUNNER_TEMP="$work" \
    SSH_HOST=server.example SSH_USER=voidmarch-preview SSH_KEY=key DEPLOY_ID=run1 \
    DEPLOY_ENV=preview IMAGE="$image" PR_NUMBER=534 "$@" \
    bash "$here/deploy-ssh.sh" "$work/upload" > "$work/out" 2>&1
}

run || fail "a preview's deploy: $(cat "$work/out")"
want="DEPLOY_ENV='preview' DEPLOY_DIR='voidmarch-deploy/run1' IMAGE='$image' PR_NUMBER='534' RELEASE_TAG='' DEPLOY_ACTION='deploy' sh \"\$HOME/voidmarch-deploy/run1/deploy.sh\""
[[ "$(tail -n 1 "$work/calls")" == "$want" ]] || fail "a preview's deploy runs '$(tail -n 1 "$work/calls")', want '$want'"

run IMAGE= DEPLOY_ACTION=remove || fail "a preview's removal: $(cat "$work/out")"
want="DEPLOY_ENV='preview' DEPLOY_DIR='voidmarch-deploy/run1' IMAGE='' PR_NUMBER='534' RELEASE_TAG='' DEPLOY_ACTION='remove' sh \"\$HOME/voidmarch-deploy/run1/deploy.sh\""
[[ "$(tail -n 1 "$work/calls")" == "$want" ]] || fail "a preview's removal runs '$(tail -n 1 "$work/calls")', want '$want'"

run DEPLOY_ENV=production PR_NUMBER= || fail "production: $(cat "$work/out")"
grep -q "DEPLOY_ENV='production'.*PR_NUMBER=''.*DEPLOY_ACTION='deploy'" "$work/calls" || fail "production runs '$(tail -n 1 "$work/calls")'"

# The tag staging or production shows as its version (#442).
for tag in v1.2.0 v1.2.0-rc.1; do
  run DEPLOY_ENV=production PR_NUMBER= RELEASE_TAG="$tag" || fail "production with $tag: $(cat "$work/out")"
  grep -q "PR_NUMBER='' RELEASE_TAG='$tag' DEPLOY_ACTION='deploy'" "$work/calls" || fail "production with $tag runs '$(tail -n 1 "$work/calls")'"
done

# Each value goes into the server's command line: anything else is refused
# before ssh runs.
for bad in "PR_NUMBER=99" "PR_NUMBER=10000" "PR_NUMBER=0534" "PR_NUMBER=534'; true '" "PR_NUMBER=534 " \
  "IMAGE=" "IMAGE=ghcr.io/starquake/voidmarch:pr-534" "DEPLOY_ACTION=delete" "DEPLOY_ACTION=remove" \
  "DEPLOY_ENV=pre'view" "SSH_HOST=-oProxyCommand=true" "DEPLOY_ID=a;b" \
  "RELEASE_TAG=1.2.0" "RELEASE_TAG=v1.2" "RELEASE_TAG=v1.2.0-beta" "RELEASE_TAG=v1.2.0'; true '" $'RELEASE_TAG=v1.2.0\nUser=root'; do
  if run "$bad"; then
    fail "deploy-ssh.sh accepted $bad"
  fi
  [[ ! -s "$work/calls" ]] || fail "$bad: ssh ran: $(cat "$work/calls")"
done

if [[ "$failed" -ne 0 ]]; then
  exit 1
fi
echo "deploy-ssh.sh: ok"
