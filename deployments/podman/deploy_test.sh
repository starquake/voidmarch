#!/usr/bin/env bash
# deploy_test.sh: runs deploy.sh in a temporary home against stub podman,
# systemctl, curl, flock, Quadlet, date, cp and df, and checks what it installs,
# runs and copies.
set -uo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
digest="sha256:$(printf '%064d' 0)"
image="ghcr.io/starquake/voidmarch@$digest"
old_hex="$(printf '%064d' 1)"
old_image="ghcr.io/starquake/voidmarch@sha256:$old_hex"
copy_glob='[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]T[0-9][0-9][0-9][0-9][0-9][0-9]Z-*'
real_date="$(command -v date)"
real_cp="$(command -v cp)"
failed=0

fail() {
  echo "FAIL: $*" >&2
  failed=1
}

# setup makes a home with stubs that log their arguments to ~/calls.
setup() {
  home="$(mktemp -d)"
  mkdir -p "$home/bin"
  # shellcheck disable=SC2016 # the stub expands its own arguments
  printf '#!/bin/sh\necho "flock $*" >> "$HOME/calls"\n' > "$home/bin/flock"
  # The game is in the state SYSTEMCTL_STATE, active unless set; set empty,
  # is-active prints nothing, as when it can't reach systemd.
  cat > "$home/bin/systemctl" <<'STUB'
#!/bin/sh
echo "systemctl $*" >> "$HOME/calls"
# STOP_FAIL makes stop fail, as for a unit systemd has not loaded.
if [ "$2" = stop ] && [ -n "${STOP_FAIL:-}" ]; then
  exit 5
fi
if [ "$2" = restart ] && [ -n "${RESTART_FAIL:-}" ]; then
  exit 1
fi
# RELOAD_FAIL=once fails a run's first daemon-reload, RELOAD_FAIL=always
# each one. RELOAD_SIGNAL sends deploy.sh that signal during the first one.
if [ "$2" = daemon-reload ]; then
  first="$HOME/.reloaded-${DEPLOY_DIR##*/}"
  if [ ! -e "$first" ]; then
    touch "$first"
    [ -z "${RELOAD_SIGNAL:-}" ] || kill -"$RELOAD_SIGNAL" "$PPID"
    [ -z "${RELOAD_FAIL:-}" ] || exit 1
  fi
  [ "${RELOAD_FAIL:-}" != always ] || exit 1
fi
if [ "$2" = is-active ]; then
  echo "${SYSTEMCTL_STATE-active}"
  [ "${SYSTEMCTL_STATE-active}" = active ]
fi
STUB
  # FAKE_NOW sets the clock. A copy logs the image the installed unit holds at
  # that moment. CP_FAIL makes it fail after it wrote, like a full disk.
  # CP_SIGNAL sends deploy.sh that signal while it copies, as a cancel or a
  # lost connection would.
  cat > "$home/bin/date" <<STUB
#!/bin/sh
[ -z "\${FAKE_NOW:-}" ] || { echo "\$FAKE_NOW"; exit 0; }
exec "$real_date" "\$@"
STUB
  cat > "$home/bin/cp" <<STUB
#!/bin/sh
echo "cp unit=\$(sed -n 's/^Image=//p' "\$HOME/.config/containers/systemd/voidmarch.container" 2> /dev/null)" >> "\$HOME/calls"
[ -z "\${CP_SIGNAL:-}" ] || kill -"\$CP_SIGNAL" "\$PPID"
if [ -n "\${CP_FAIL:-}" ]; then
  "$real_cp" "\$@"
  exit 1
fi
exec "$real_cp" "\$@"
STUB
  # The image is never here yet, so deploy.sh pulls it. unshare runs its
  # command as it is. PULL_SIGNAL sends deploy.sh that signal while it pulls.
  cat > "$home/bin/podman" <<'STUB'
#!/bin/sh
echo "podman $*" >> "$HOME/calls"
[ "$1" != pull ] || [ -z "${PULL_SIGNAL:-}" ] || kill -"$PULL_SIGNAL" "$PPID"
if [ "$1" = unshare ]; then
  shift
  exec "$@"
fi
[ "$1" != image ]
STUB
  # CURL_FAIL makes the server never healthy.
  cat > "$home/bin/curl" <<'STUB'
#!/bin/sh
echo "curl $*" >> "$HOME/calls"
[ -z "${CURL_FAIL:-}" ]
STUB
  # The server's user is the environment's, voidmarch-<env>, unless FAKE_USER
  # says otherwise.
  cat > "$home/bin/id" <<STUB
#!/bin/sh
if [ "\$1" = -un ]; then
  echo "\${FAKE_USER-voidmarch-\$DEPLOY_ENV}"
  exit 0
fi
exec "$(command -v id)" "\$@"
STUB
  # The disk has FAKE_FREE_KB KiB free, plenty unless set; set empty, df
  # prints only its header. DF_FAIL makes df fail.
  cat > "$home/bin/df" <<'STUB'
#!/bin/sh
echo "df $*" >> "$HOME/calls"
[ -z "${DF_FAIL:-}" ] || exit 1
echo 'Filesystem 1024-blocks Used Available Capacity Mounted on'
[ "${FAKE_FREE_KB-x}" != "" ] || exit 0
echo "/dev/vda1 104857600 1048576 ${FAKE_FREE_KB-103809024} 2% /"
STUB
  cat > "$home/bin/quadlet" <<'STUB'
#!/bin/sh
echo "quadlet $*" >> "$HOME/calls"
exit "${QUADLET_EXIT:-0}"
STUB
  chmod +x "$home/bin/"*
}

# upload ENV ID: what deploy-ssh.sh would have copied into the home.
upload() {
  mkdir -p "$home/voidmarch-deploy/$2"
  cp "$here/deploy.sh" "$here/$1.container" "$home/voidmarch-deploy/$2/"
}

# upload_script ID: deploy.sh alone, as a preview's removal sends it.
upload_script() {
  mkdir -p "$home/voidmarch-deploy/$1"
  cp "$here/deploy.sh" "$home/voidmarch-deploy/$1/"
}

# deploy ENV ID [VAR=value...]: runs the uploaded deploy.sh with sh, or with
# the shell DEPLOY_SH names (DEPLOY_SH=dash, as on Debian and Ubuntu).
deploy() {
  local env="$1" id="$2"
  shift 2
  env HOME="$home" PATH="$home/bin:$PATH" XDG_RUNTIME_DIR="$home" QUADLET="$home/bin/quadlet" \
    HEALTH_SLEEP=0 DEPLOY_ENV="$env" DEPLOY_DIR="voidmarch-deploy/$id" IMAGE="$image" "$@" \
    "${DEPLOY_SH:-sh}" "$home/voidmarch-deploy/$id/deploy.sh" > "$home/out" 2>&1
}

# hex N: a digest made of the number N.
hex() {
  printf '%064d' "$1"
}

unit() {
  echo "$home/.config/containers/systemd/voidmarch.container"
}

# preview_unit N: pull request N's installed unit.
preview_unit() {
  echo "$home/.config/containers/systemd/voidmarch-pr-$1.container"
}

# previews: the pull requests with an installed preview, in order.
previews() {
  find "$home/.config/containers/systemd" -name 'voidmarch-pr-*.container' 2> /dev/null |
    sed 's/.*voidmarch-pr-\([0-9]*\)\.container$/\1/' | sort -n | paste -sd ' ' -
}

# copies: the names of the database copies in ~/data/backups, oldest first.
copies() {
  find "$home/data/backups" -mindepth 1 -maxdepth 1 -type d -name "$copy_glob" -exec basename {} \; 2> /dev/null | sort
}

# database: a stopped game's SQLite files in ~/data/voidmarch.
database() {
  mkdir -p "$home/data/voidmarch"
  echo db > "$home/data/voidmarch/voidmarch.db"
  echo wal > "$home/data/voidmarch/voidmarch.db-wal"
  echo shm > "$home/data/voidmarch/voidmarch.db-shm"
  chmod 640 "$home/data/voidmarch/voidmarch.db"
}

for env in production staging test development; do
  setup
  upload "$env" run1
  if ! deploy "$env" run1; then
    fail "$env: deploy.sh failed: $(cat "$home/out")"
  fi
  if ! grep -qx "Image=$image" "$(unit)"; then
    fail "$env: the installed unit has no Image=$image"
  fi
  if ! grep -q "^podman pull --quiet $image" "$home/calls"; then
    fail "$env: the image was not pulled"
  fi
  if [[ "$(grep ^systemctl "$home/calls")" != $'systemctl --user daemon-reload\nsystemctl --user restart voidmarch.service' ]]; then
    fail "$env: systemctl calls = '$(grep ^systemctl "$home/calls")', want daemon-reload then restart"
  fi
  if [[ ! -d "$home/data/voidmarch" ]]; then
    fail "$env: ~/data/voidmarch was not made"
  fi
  if [[ -n "$(copies)" ]]; then
    fail "$env: the first deploy made a copy of no database: $(copies)"
  fi
  if [[ -e "$home/voidmarch-deploy/run1" ]]; then
    fail "$env: the upload was left behind"
  fi
  rm -rf "$home"
done

setup
upload staging run1
if deploy staging run1 IMAGE=ghcr.io/starquake/voidmarch:edge; then
  fail "deploy.sh accepted an image without a digest"
fi
if [[ -e "$(unit)" || -e "$home/calls" ]]; then
  fail "deploy.sh went on after a bad image"
fi
if [[ -e "$home/voidmarch-deploy/run1" ]]; then
  fail "the upload was left behind after a bad image"
fi
rm -rf "$home"

setup
upload staging run1
if deploy staging run1 QUADLET_EXIT=1; then
  fail "deploy.sh went on after Quadlet rejected the unit"
fi
if [[ -e "$(unit)" ]] || grep -q "^systemctl\|^podman pull" "$home/calls"; then
  fail "deploy.sh changed something after Quadlet rejected the unit"
fi
rm -rf "$home"

setup
mkdir -p "$home/elsewhere"
if env HOME="$home" PATH="$home/bin:$PATH" DEPLOY_ENV=staging DEPLOY_DIR=elsewhere IMAGE="$image" \
  sh "$here/deploy.sh" > /dev/null 2>&1; then
  fail "deploy.sh accepted a DEPLOY_DIR outside voidmarch-deploy/"
fi
if [[ ! -d "$home/elsewhere" ]]; then
  fail "deploy.sh removed a DEPLOY_DIR outside voidmarch-deploy/"
fi
rm -rf "$home"

# A pull request's preview (#537): its own unit, port 20000 + its number,
# container and database, beside the others.
setup
upload preview run1
deploy preview run1 PR_NUMBER=534 || fail "preview #534: $(cat "$home/out")"
u="$(preview_unit 534)"
for line in "Image=$image" 'ContainerName=voidmarch-pr-534' 'PublishPort=127.0.0.1:20534:8080' \
  'Volume=%h/data/pr-534:/data:Z,U' 'Description=Voidmarch (pull request #534)'; do
  grep -qxF "$line" "$u" || fail "preview #534's unit has no $line"
done
if grep -q '@[A-Z_]*@' "$u"; then
  fail "preview #534's unit has a value left to fill in: $(grep '@[A-Z_]*@' "$u")"
fi
[[ ! -e "$(unit)" ]] || fail "a preview installed voidmarch.container"
[[ -d "$home/data/pr-534" ]] || fail "the preview's data folder pr-534 was not made"
[[ ! -e "$home/data/voidmarch" ]] || fail "a preview made the data folder voidmarch"
if [[ "$(grep ^systemctl "$home/calls")" != $'systemctl --user daemon-reload\nsystemctl --user restart voidmarch-pr-534.service' ]]; then
  fail "preview #534: systemctl calls = '$(grep ^systemctl "$home/calls")', want daemon-reload then restart of voidmarch-pr-534"
fi
grep -q '^curl .*127\.0\.0\.1:20534/healthz' "$home/calls" || fail "preview #534's health was not checked on 20534"
touch "$home/data/pr-534/marker"
upload preview run2
deploy preview run2 PR_NUMBER=1234 || fail "preview #1234: $(cat "$home/out")"
grep -qxF 'PublishPort=127.0.0.1:21234:8080' "$(preview_unit 1234)" || fail "preview #1234 is not on 21234"
upload preview run3
deploy preview run3 PR_NUMBER=534 || fail "preview #534 again: $(cat "$home/out")"
[[ -e "$home/data/pr-534/marker" ]] || fail "redeploying preview #534 emptied its database"
[[ "$(previews)" == "534 1234" ]] || fail "previews = '$(previews)', want 534 1234"
[[ -z "$(copies)" ]] || fail "a preview made a copy of its database: $(copies)"
rm -rf "$home"

# Each unit tells its server where it runs, in its [Container] section, for
# the version the game shows (#442).
# section FILE LINE: the section of FILE that holds LINE, once for each time.
section() {
  awk -v want="$2" '/^\[.*\]$/ { s = $0 } $0 == want { print s }' "$1"
}
setup
upload staging run1
deploy staging run1 RELEASE_TAG=v1.2.0-rc.1 || fail "staging with a tag: $(cat "$home/out")"
for line in Environment=DEPLOY_ENV=staging Environment=RELEASE_TAG=v1.2.0-rc.1; do
  [[ "$(section "$(unit)" "$line")" == "[Container]" ]] || fail "staging's unit has '$(section "$(unit)" "$line")' for $line, want it once in [Container]"
done
if grep -q '^Environment=PR_NUMBER=' "$(unit)"; then
  fail "staging's unit has a PR_NUMBER"
fi
rm -rf "$home"
setup
upload test run1
deploy test run1 PR_NUMBER= || fail "test: $(cat "$home/out")"
[[ "$(section "$(unit)" Environment=DEPLOY_ENV=test)" == "[Container]" ]] || fail "test's unit has no DEPLOY_ENV=test in [Container]"
if grep -q '^Environment=\(PR_NUMBER\|RELEASE_TAG\)=' "$(unit)"; then
  fail "test's unit has a PR_NUMBER or a RELEASE_TAG: $(grep '^Environment=' "$(unit)")"
fi
rm -rf "$home"
setup
upload preview run1
deploy preview run1 PR_NUMBER=578 || fail "preview #578: $(cat "$home/out")"
for line in Environment=DEPLOY_ENV=preview Environment=PR_NUMBER=578; do
  [[ "$(section "$(preview_unit 578)" "$line")" == "[Container]" ]] || fail "preview #578's unit has no $line in [Container]"
done
rm -rf "$home"
for tag in 1.2.0 v1.2 v1.2.0-beta 'v1.2.0;true' 'v1.2.0 ' $'v1.2.0\nUser=root'; do
  setup
  upload production run1
  if deploy production run1 RELEASE_TAG="$tag"; then
    fail "production deployed with RELEASE_TAG '$tag'"
  fi
  [[ ! -e "$(unit)" && ! -e "$home/calls" ]] || fail "RELEASE_TAG '$tag': deploy.sh went on: $(cat "$home/calls" 2> /dev/null)"
  rm -rf "$home"
done

# A preview's redeploy with a new image removes the one it ran before, once
# the new one is healthy. Podman refuses one still in use (the stub's
# "image" calls all fail), which the deploy doesn't mind.
setup
upload preview run1
deploy preview run1 PR_NUMBER=534 IMAGE="$old_image" || fail "preview #534 on the old image: $(cat "$home/out")"
rm "$home/calls"
upload preview run2
deploy preview run2 PR_NUMBER=534 || fail "preview #534 on a new image: $(cat "$home/out")"
grep -qx "podman image rm $old_image" "$home/calls" || fail "a redeploy kept the image it replaced: $(grep '^podman' "$home/calls")"
if grep -q "^podman image rm $image" "$home/calls"; then
  fail "a redeploy removed its own new image"
fi
rm "$home/calls"
upload preview run3
deploy preview run3 PR_NUMBER=534 || fail "preview #534 on the same image: $(cat "$home/out")"
if grep -q '^podman image rm' "$home/calls"; then
  fail "a redeploy on the same image removed an image"
fi
rm "$home/calls"
upload preview run4
if deploy preview run4 PR_NUMBER=534 IMAGE="$old_image" CURL_FAIL=1 HEALTH_TRIES=2; then
  fail "a preview that never got healthy deployed"
fi
if grep -q '^podman image rm' "$home/calls"; then
  fail "a preview that never got healthy removed the image before it"
fi
rm -rf "$home"

# Each environment deploys only as its own user: a key or a secret mixed up
# between environments changes nothing.
for user in voidmarch-test voidmarch-preview root ""; do
  setup
  upload production run1
  if deploy production run1 FAKE_USER="$user"; then
    fail "production deployed as '$user'"
  fi
  [[ ! -e "$(unit)" && ! -e "$home/calls" ]] || fail "production as '$user': deploy.sh went on: $(cat "$home/calls" 2> /dev/null)"
  grep -q "runs as '$user', not voidmarch-production" "$home/out" || fail "production as '$user' does not say why: $(cat "$home/out")"
  rm -rf "$home"
done
setup
upload preview run1
deploy preview run1 PR_NUMBER=534 || fail "preview #534: $(cat "$home/out")"
upload_script gone
if deploy preview gone PR_NUMBER=534 DEPLOY_ACTION=remove FAKE_USER=voidmarch-test; then
  fail "a preview was removed as voidmarch-test"
fi
[[ "$(previews)" == 534 ]] || fail "a removal as voidmarch-test took preview #534"
rm -rf "$home"

# Only pull requests 100 to 9999 have a name in the server's Caddy site.
for n in "" 99 10000 0534 12a 534x '534 1' '534;true' -534; do
  setup
  upload preview run1
  if deploy preview run1 PR_NUMBER="$n"; then
    fail "a preview for PR_NUMBER '$n' deployed"
  fi
  [[ -z "$(previews)" && ! -e "$home/calls" ]] || fail "PR_NUMBER '$n': deploy.sh went on: $(cat "$home/calls" 2> /dev/null)"
  rm -rf "$home"
done

# At most 10 previews: a new one takes the place of the one deployed longest
# ago. A redeploy counts as a deploy, and makes no room.
setup
for n in 100 101 102 103 104 105 106 107 108 109; do
  upload preview "run$n"
  deploy preview "run$n" PR_NUMBER="$n" FAKE_NOW="20261201T000${n}Z" || fail "preview #$n: $(cat "$home/out")"
  touch "$home/data/pr-$n/voidmarch.db"
done
[[ "$(previews)" == "100 101 102 103 104 105 106 107 108 109" ]] || fail "10 previews: '$(previews)'"
upload preview again
deploy preview again PR_NUMBER=100 FAKE_NOW=20261202T000000Z || fail "preview #100 again: $(cat "$home/out")"
[[ "$(previews)" == "100 101 102 103 104 105 106 107 108 109" ]] || fail "a redeploy made room: '$(previews)'"
rm "$home/calls"
upload preview run110
deploy preview run110 PR_NUMBER=110 FAKE_NOW=20261202T000100Z || fail "preview #110: $(cat "$home/out")"
[[ "$(previews)" == "100 102 103 104 105 106 107 108 109 110" ]] || fail "after #110: previews = '$(previews)', want #101 gone"
[[ ! -e "$home/data/pr-101" ]] || fail "#101's database stayed when it made room"
[[ -e "$home/data/pr-102/voidmarch.db" ]] || fail "making room touched #102's database"
grep -qx 'systemctl --user stop voidmarch-pr-101.service' "$home/calls" || fail "#101 was not stopped when it made room"
grep -q 'Removed the preview of pull request #101' "$home/out" || fail "the deploy does not say it removed #101: $(cat "$home/out")"
rm -rf "$home"

# A unit without a time (installed by hand) is the first to make room.
setup
for n in 100 101 102 103 104 105 106 107 108 109; do
  upload preview "run$n"
  deploy preview "run$n" PR_NUMBER="$n" FAKE_NOW="20261201T000${n}Z" || fail "preview #$n: $(cat "$home/out")"
done
sed -i.bak '/^# Deployed at /d' "$(preview_unit 105)" && rm "$(preview_unit 105).bak"
upload preview run110
deploy preview run110 PR_NUMBER=110 FAKE_NOW=20261202T000000Z || fail "preview #110: $(cat "$home/out")"
[[ "$(previews)" == "100 101 102 103 104 106 107 108 109 110" ]] || fail "without a time: previews = '$(previews)', want #105 gone"
rm -rf "$home"

# The same in any locale: glibc's en_US skips the blank before the number, which
# would sort #534 without a time after the timed ones.
setup
for n in 100 101 102 103 104 105 106 107 108; do
  upload preview "run$n"
  deploy preview "run$n" PR_NUMBER="$n" FAKE_NOW="20261201T000${n}Z" || fail "preview #$n: $(cat "$home/out")"
done
upload preview run534
deploy preview run534 PR_NUMBER=534 || fail "preview #534: $(cat "$home/out")"
sed -i.bak '/^# Deployed at /d' "$(preview_unit 534)" && rm "$(preview_unit 534).bak"
upload preview run110
deploy preview run110 PR_NUMBER=110 LC_ALL=en_US.UTF-8 FAKE_NOW=20261202T000000Z || fail "preview #110 in en_US: $(cat "$home/out")"
[[ "$(previews)" == "100 101 102 103 104 105 106 107 108 110" ]] || fail "in en_US: previews = '$(previews)', want #534 gone"
rm -rf "$home"

# A new preview needs PREVIEW_MIN_FREE_KB (5 GiB) free on the disk of ~/data,
# or of the home before the first preview: with less, it is refused before
# anything changes. A redeploy is not checked.
min_kb=5242880
setup
upload preview run1
deploy preview run1 PR_NUMBER=534 FAKE_FREE_KB="$min_kb" || fail "a new preview with exactly enough room: $(cat "$home/out")"
grep -qx "df -Pk $home" "$home/calls" || fail "the first preview did not read the free space of the home: $(grep '^df' "$home/calls")"
[[ -e "$(preview_unit 534)" ]] || fail "a new preview with exactly enough room was not installed"
rm "$home/calls"
upload preview run2
deploy preview run2 PR_NUMBER=534 FAKE_FREE_KB=0 || fail "a redeploy on a full disk: $(cat "$home/out")"
upload preview run3
if deploy preview run3 PR_NUMBER=535 FAKE_FREE_KB="$((min_kb - 1))"; then
  fail "a new preview deployed with too little room"
fi
grep -qx "df -Pk $home/data" "$home/calls" || fail "a new preview did not read the free space of ~/data: $(grep '^df' "$home/calls")"
grep -q '^error: only 5119 MiB free .* needs 5120 MiB' "$home/out" || fail "a refused preview does not say why: $(cat "$home/out")"
[[ "$(previews)" == 534 && ! -e "$home/data/pr-535" ]] || fail "a refused preview left a unit or a data folder: '$(previews)'"
rm -rf "$home"
for free in "" x 12a; do
  setup
  upload preview run1
  if deploy preview run1 PR_NUMBER=534 FAKE_FREE_KB="$free"; then
    fail "a new preview deployed when the free space read '$free'"
  fi
  grep -q "^error: could not read the free space of .*: '$free'" "$home/out" || fail "free space '$free': the error does not say so: $(cat "$home/out")"
  rm -rf "$home"
done
# A refusal leaves no trace: no pull, no unit, no folder, no upload. Also
# when df fails.
for how in FAKE_FREE_KB=1024 DF_FAIL=1; do
  setup
  upload preview run1
  if deploy preview run1 PR_NUMBER=534 "$how"; then
    fail "$how: a new preview deployed"
  fi
  case "$how" in
    DF_FAIL=*) grep -q '^error: could not read the free space of [^:]*; nothing was changed' "$home/out" || fail "$how: the error does not say so: $(cat "$home/out")" ;;
  esac
  # Read under the lock, so two new previews never both pass on the same room.
  [[ "$(grep '^flock\|^df' "$home/calls")" == $'flock -w 900 9\ndf -Pk '"$home" ]] || fail "$how: the free space was not read once, after the lock: $(grep '^flock\|^df' "$home/calls")"
  ! grep -q '^podman\|^systemctl' "$home/calls" || fail "$how: a refused preview ran: $(grep '^podman\|^systemctl' "$home/calls")"
  [[ ! -e "$home/data" && ! -e "$home/.config" ]] || fail "$how: a refused preview made ~/data or ~/.config"
  [[ ! -e "$home/voidmarch-deploy/run1" ]] || fail "$how: a refused preview left its upload"
  [[ -z "$(find "$home" -maxdepth 1 -name '.deploy.*' ! -name .deploy.lock)" ]] || fail "$how: a refused preview left its own folder"
  rm -rf "$home"
done
# With 10 previews, a refused one removes none of them to make room.
setup
for n in 100 101 102 103 104 105 106 107 108 109; do
  upload preview "run$n"
  deploy preview "run$n" PR_NUMBER="$n" FAKE_NOW="20261201T000${n}Z" || fail "preview #$n: $(cat "$home/out")"
done
upload preview run110
if deploy preview run110 PR_NUMBER=110 FAKE_FREE_KB=0; then
  fail "an 11th preview deployed on a full disk"
fi
[[ "$(previews)" == "100 101 102 103 104 105 106 107 108 109" ]] || fail "a refused 11th preview made room: '$(previews)'"
rm -rf "$home"

# Removing a preview: its unit, database and image go; the others stay. It
# needs no image or unit, as on a closed pull request.
setup
for n in 534 535; do
  upload preview "run$n"
  deploy preview "run$n" PR_NUMBER="$n" || fail "preview #$n: $(cat "$home/out")"
done
rm "$home/calls"
upload_script gone
deploy preview gone PR_NUMBER=534 DEPLOY_ACTION=remove IMAGE= || fail "removing #534: $(cat "$home/out")"
[[ "$(previews)" == 535 ]] || fail "after removing #534: previews = '$(previews)'"
[[ ! -e "$home/data/pr-534" ]] || fail "removing #534 kept its database"
[[ -d "$home/data/pr-535" ]] || fail "removing #534 touched #535's database"
if [[ "$(grep ^systemctl "$home/calls")" != $'systemctl --user stop voidmarch-pr-534.service\nsystemctl --user daemon-reload' ]]; then
  fail "removing #534: systemctl calls = '$(grep ^systemctl "$home/calls")', want stop then daemon-reload"
fi
grep -qx "podman image rm $image" "$home/calls" || fail "removing #534 left its image"
# The image may run as another user, whose files only the user namespace can remove.
grep -qx "podman unshare rm -rf $home/data/pr-534" "$home/calls" || fail "removing #534 did not remove its database inside the user namespace"
[[ ! -e "$home/voidmarch-deploy/gone" ]] || fail "the removal's upload was left behind"
rm "$home/calls"
upload_script again
deploy preview again PR_NUMBER=534 DEPLOY_ACTION=remove || fail "removing #534 twice: $(cat "$home/out")"
! grep -q '^systemctl\|^podman' "$home/calls" || fail "removing a preview that is gone ran: $(cat "$home/calls")"
upload_script bad
if deploy preview bad PR_NUMBER=535 DEPLOY_ACTION=delete; then
  fail "deploy.sh accepted DEPLOY_ACTION=delete"
fi
[[ "$(previews)" == 535 ]] || fail "a bad DEPLOY_ACTION removed a preview"
rm -rf "$home"

# A unit systemd has not loaded (one put there by hand, or refused by a newer
# Quadlet) can't be stopped, but doesn't run: it is removed all the same,
# also to make room.
setup
upload preview run1
deploy preview run1 PR_NUMBER=534 || fail "preview #534: $(cat "$home/out")"
upload_script gone
deploy preview gone PR_NUMBER=534 DEPLOY_ACTION=remove STOP_FAIL=1 SYSTEMCTL_STATE=inactive || fail "removing #534 that won't stop: $(cat "$home/out")"
[[ -z "$(previews)" && ! -e "$home/data/pr-534" ]] || fail "a preview that won't stop was not removed: '$(previews)'"
for n in 100 101 102 103 104 105 106 107 108 109; do
  upload preview "run$n"
  deploy preview "run$n" PR_NUMBER="$n" FAKE_NOW="20261201T000${n}Z" || fail "preview #$n: $(cat "$home/out")"
done
upload preview run110
deploy preview run110 PR_NUMBER=110 STOP_FAIL=1 SYSTEMCTL_STATE=inactive FAKE_NOW=20261202T000000Z || fail "making room past a unit that won't stop: $(cat "$home/out")"
[[ "$(previews)" == "101 102 103 104 105 106 107 108 109 110" ]] || fail "past a unit that won't stop: previews = '$(previews)', want #100 gone"
# One that won't stop and still runs stays, and the removal says so.
upload_script stuck
if deploy preview stuck PR_NUMBER=110 DEPLOY_ACTION=remove STOP_FAIL=1; then
  fail "a preview that won't stop and still runs was removed"
fi
[[ -e "$(preview_unit 110)" && -d "$home/data/pr-110" ]] || fail "a preview that still runs lost its unit or database"
rm -rf "$home"

# Only a preview is removed this way.
setup
upload test run1
deploy test run1 || fail "test: $(cat "$home/out")"
upload_script gone
if deploy test gone DEPLOY_ACTION=remove; then
  fail "deploy.sh removed test"
fi
[[ -e "$(unit)" ]] || fail "a removal on test took its unit"
rm -rf "$home"

# Development runs main only: a preview there is refused, as is test's old slot.
setup
upload development main1
deploy development main1 || fail "development: $(cat "$home/out")"
if ! grep -qx 'PublishPort=127.0.0.1:8122:8080' "$(unit)"; then
  fail "development's unit is not on port 8122"
fi
mkdir -p "$home/voidmarch-deploy/pr1"
cp "$here/deploy.sh" "$here/development.container" "$home/voidmarch-deploy/pr1/"
cp "$here/development.container" "$home/voidmarch-deploy/pr1/development-preview.container"
if deploy development-preview pr1 PR_NUMBER=700; then
  fail "deploy.sh accepted the old development-preview"
fi
mkdir -p "$home/voidmarch-deploy/pr1"
cp "$here/deploy.sh" "$home/voidmarch-deploy/pr1/"
cp "$here/development.container" "$home/voidmarch-deploy/pr1/test-preview.container"
if deploy test-preview pr1 PR_NUMBER=700; then
  fail "deploy.sh accepted the old test-preview"
fi
rm -rf "$home"

# A copy of the database: made with the game stopped, named after the time
# and the image that ran on it, before the new version is installed.
for env in production staging test development; do
  setup
  upload "$env" run1
  deploy "$env" run1 IMAGE="$old_image" || fail "$env old: $(cat "$home/out")"
  database
  rm "$home/calls"
  upload "$env" run2
  deploy "$env" run2 FAKE_NOW=20261217T120000Z || fail "$env: $(cat "$home/out")"
  name="20261217T120000Z-$old_hex"
  if [[ "$(copies)" != "$name" ]]; then
    fail "$env: copies = '$(copies)', want $name"
  fi
  for f in voidmarch.db voidmarch.db-wal voidmarch.db-shm; do
    if ! cmp -s "$home/data/voidmarch/$f" "$home/data/backups/$name/$f"; then
      fail "$env: the copy has no $f like the database's"
    fi
  done
  # shellcheck disable=SC2012 # ls -l only for the mode
  if [[ "$(ls -l "$home/data/backups/$name/voidmarch.db" | cut -c1-10)" != -rw-r----- ]]; then
    fail "$env: the copy did not keep the database's mode"
  fi
  # Copied with the game stopped and the old unit still installed.
  if [[ "$(grep '^systemctl\|^cp' "$home/calls")" != $'systemctl --user is-active voidmarch.service\nsystemctl --user stop voidmarch.service\ncp unit='"$old_image"$'\nsystemctl --user daemon-reload\nsystemctl --user restart voidmarch.service' ]]; then
    fail "$env: calls = '$(grep '^systemctl\|^cp' "$home/calls")', want is-active, stop, cp with the old unit, daemon-reload, restart"
  fi
  if ! grep -qx "Image=$image" "$(unit)"; then
    fail "$env: the new unit was not installed after the copy"
  fi
  rm -rf "$home"
done

# The real clock names a copy too; a game that was not running is not stopped.
setup
upload production run1
deploy production run1 IMAGE="$old_image" || fail "production old: $(cat "$home/out")"
database
rm "$home/calls"
upload production run2
deploy production run2 SYSTEMCTL_STATE=inactive || fail "production, game stopped: $(cat "$home/out")"
if [[ ! "$(copies)" =~ ^[0-9]{8}T[0-9]{6}Z-$old_hex$ ]]; then
  fail "with the game stopped: copies = '$(copies)', want <UTC time>-$old_hex"
fi
if grep -q "^systemctl --user stop" "$home/calls"; then
  fail "deploy.sh stopped a game that was not running"
fi
rm -rf "$home"

# A database without a unit (installed by hand): the copy is named unknown.
# An empty database folder gets no copy.
setup
mkdir -p "$home/data/voidmarch"
upload production run1
deploy production run1 || fail "production, empty folder: $(cat "$home/out")"
[[ -z "$(copies)" ]] || fail "an empty database folder was copied: $(copies)"
rm "$(unit)"
database
upload production run2
deploy production run2 FAKE_NOW=20261217T120000Z || fail "production, no unit: $(cat "$home/out")"
[[ "$(copies)" == 20261217T120000Z-unknown ]] || fail "without a unit: copies = '$(copies)', want 20261217T120000Z-unknown"
rm -rf "$home"

# The newest copy of each digest is kept, for the 5 digests with the newest
# copies. Failed deploys of one version never push out the copy from the
# version before it. Nothing else in ~/data/backups is touched.
setup
upload production run1
deploy production run1 IMAGE="$old_image" || fail "production old: $(cat "$home/out")"
database
mkdir -p "$home/data/backups/20250101T000000Z-$(hex 2)"
for t in 20250201T000000Z 20250301T000000Z 20250401T000000Z 20250501T000000Z 20250601T000000Z; do
  mkdir -p "$home/data/backups/$t-$old_hex"
done
mkdir -p "$home/data/backups/by-hand"
touch "$home/data/backups/20240101T000000Z-file"
upload production run2
deploy production run2 FAKE_NOW=20261217T120000Z || fail "production, prune: $(cat "$home/out")"
want="20250101T000000Z-$(hex 2)
20261217T120000Z-$old_hex"
[[ "$(copies)" == "$want" ]] || fail "after the prune of one digest: copies = '$(copies)', want the newest of each digest"
[[ -d "$home/data/backups/by-hand" ]] || fail "the prune removed a folder not named like a copy"
[[ -f "$home/data/backups/20240101T000000Z-file" ]] || fail "the prune removed a file"
rm -rf "$home"

# A sixth digest pushes out the one whose newest copy is oldest; unknown
# counts as a digest of its own.
setup
upload production run1
deploy production run1 IMAGE="$old_image" || fail "production old: $(cat "$home/out")"
database
for copy in "20250101T000000Z-$(hex 2)" "20250201T000000Z-$(hex 3)" "20250301T000000Z-$(hex 4)" \
  "20250401T000000Z-$(hex 5)" "20250415T000000Z-$(hex 6)" "20250501T000000Z-$(hex 6)" 20250601T000000Z-unknown; do
  mkdir -p "$home/data/backups/$copy"
done
upload production run2
deploy production run2 FAKE_NOW=20261217T120000Z || fail "production, six digests: $(cat "$home/out")"
want="20250301T000000Z-$(hex 4)
20250401T000000Z-$(hex 5)
20250501T000000Z-$(hex 6)
20250601T000000Z-unknown
20261217T120000Z-$old_hex"
[[ "$(copies)" == "$want" ]] || fail "after the prune of six digests: copies = '$(copies)', want the 5 newest digests, one copy each"
rm -rf "$home"

# A failed copy stops the deploy before the unit changes, and the old version
# runs on.
setup
upload production run1
deploy production run1 IMAGE="$old_image" || fail "production old: $(cat "$home/out")"
database
rm "$home/calls"
upload production run2
if deploy production run2 CP_FAIL=1; then
  fail "deploy.sh went on after the copy failed"
fi
if ! grep -qx "Image=$old_image" "$(unit)"; then
  fail "a failed copy changed the unit"
fi
if [[ "$(grep ^systemctl "$home/calls")" != $'systemctl --user is-active voidmarch.service\nsystemctl --user stop voidmarch.service\nsystemctl --user start voidmarch.service' ]]; then
  fail "after a failed copy: systemctl calls = '$(grep ^systemctl "$home/calls")', want is-active, stop, start"
fi
if [[ -n "$(copies)" ]]; then
  fail "a failed copy was kept as a copy: $(copies)"
fi
if [[ -n "$(ls -A "$home/data/backups" 2> /dev/null)" ]]; then
  fail "a failed copy left something in ~/data/backups: $(ls -A "$home/data/backups")"
fi
rm -rf "$home"

# A deploy that ends after the stop and before the new version starts (a
# cancel or a lost connection) starts the old version again. PIPE has a test
# of its own below: GitHub's runner starts the test with it ignored.
for sig in HUP INT TERM; do
  setup
  upload production run1
  deploy production run1 IMAGE="$old_image" || fail "production old: $(cat "$home/out")"
  database
  rm "$home/calls"
  upload production run2
  if deploy production run2 CP_SIGNAL="$sig"; then
    fail "$sig: deploy.sh went on after the signal"
  fi
  grep -qx "Image=$old_image" "$(unit)" || fail "$sig: the unit changed"
  if [[ "$(grep ^systemctl "$home/calls")" != $'systemctl --user is-active voidmarch.service\nsystemctl --user stop voidmarch.service\nsystemctl --user start voidmarch.service' ]]; then
    fail "$sig: systemctl calls = '$(grep ^systemctl "$home/calls")', want is-active, stop, start"
  fi
  grep -q "started again" "$home/out" || fail "$sig: the deploy does not say the game started again: $(cat "$home/out")"
  [[ ! -e "$home/voidmarch-deploy/run2" ]] || fail "$sig: the upload was left behind"
  [[ -z "$(find "$home" -maxdepth 1 -type d -name '.deploy.*')" ]] || fail "$sig: the deploy's own folder was left behind"
  rm -rf "$home"
done

# A lost connection: with no terminal, deploy.sh finds out when it next
# writes, to a pipe that nobody reads any more: through SIGPIPE, or through
# the write's error where SIGPIPE is ignored. Its first write comes after the
# copy. The game starts again all the same.
setup
upload production run1
deploy production run1 IMAGE="$old_image" || fail "production old: $(cat "$home/out")"
database
rm "$home/calls"
upload production run2
mkfifo "$home/gone"
# The pipe's only reader closes before deploy.sh starts.
# shellcheck disable=SC2094 # both ends of the pipe, on purpose
exec 3<> "$home/gone" 4> "$home/gone" 3<&-
if env HOME="$home" PATH="$home/bin:$PATH" XDG_RUNTIME_DIR="$home" QUADLET="$home/bin/quadlet" \
  HEALTH_SLEEP=0 DEPLOY_ENV=production DEPLOY_DIR=voidmarch-deploy/run2 IMAGE="$image" \
  "${DEPLOY_SH:-sh}" "$home/voidmarch-deploy/run2/deploy.sh" >&4 2>&4; then
  fail "a lost connection: deploy.sh went on"
fi
exec 4>&-
grep -qx "Image=$old_image" "$(unit)" || fail "a lost connection: the unit changed"
if [[ "$(grep ^systemctl "$home/calls")" != $'systemctl --user is-active voidmarch.service\nsystemctl --user stop voidmarch.service\nsystemctl --user start voidmarch.service' ]]; then
  fail "a lost connection: systemctl calls = '$(grep ^systemctl "$home/calls")', want is-active, stop, start"
fi
[[ -n "$(copies)" ]] || fail "a lost connection: the copy was not kept"
[[ ! -e "$home/voidmarch-deploy/run2" ]] || fail "a lost connection: the upload was left behind"
rm -rf "$home"

# A failure or a signal after the copy, before the restart, starts it again
# too, with the old unit put back first, so the old version runs. A game that
# was not running stays stopped, with its old unit back too, so a reboot
# never starts a version that was never checked.
reload_start=$'systemctl --user is-active voidmarch.service\nsystemctl --user stop voidmarch.service\nsystemctl --user daemon-reload\nsystemctl --user daemon-reload'
for case in "active RELOAD_FAIL=once" "inactive RELOAD_FAIL=once" "active RELOAD_SIGNAL=TERM" "active RELOAD_FAIL=always"; do
  state="${case%% *}"
  how="${case#* }"
  setup
  upload production run1
  deploy production run1 IMAGE="$old_image" || fail "production old: $(cat "$home/out")"
  database
  rm "$home/calls"
  upload production run2
  if deploy production run2 "$how" SYSTEMCTL_STATE="$state"; then
    fail "'$case': deploy.sh went on"
  fi
  case "$case" in
    inactive*) want=$'systemctl --user is-active voidmarch.service\nsystemctl --user daemon-reload\nsystemctl --user daemon-reload' ;;
    *always) want="$reload_start" ;;
    *) want="$reload_start"$'\nsystemctl --user start voidmarch.service' ;;
  esac
  [[ "$(grep ^systemctl "$home/calls")" == "$want" ]] || fail "'$case': systemctl calls = '$(grep ^systemctl "$home/calls")', want '$want'"
  [[ -n "$(copies)" ]] || fail "'$case': the copy was not kept"
  grep -qx "Image=$old_image" "$(unit)" || fail "'$case': the old unit was not put back: $(grep '^Image=' "$(unit)")"
  # shellcheck disable=SC2012 # ls -l only for the mode
  [[ "$(ls -l "$(unit)" | cut -c1-10)" == -rw-r--r-- ]] || fail "'$case': the old unit was put back without its mode"
  case "$case" in
    *always)
      grep -q "did not start again" "$home/out" || fail "'$case': the deploy does not say the game stayed stopped: $(cat "$home/out")"
      grep -q "the old unit could not be put back or loaded" "$home/out" || fail "'$case': the deploy does not say the old unit was not loaded: $(cat "$home/out")"
      ;;
    active*) grep -q "started again on its old version" "$home/out" || fail "'$case': the deploy does not say the game started again: $(cat "$home/out")" ;;
  esac
  rm -rf "$home"
done

# With no unit installed before (one removed by hand), the new one is taken
# out again before the game starts.
setup
upload production run1
deploy production run1 IMAGE="$old_image" || fail "production old: $(cat "$home/out")"
rm "$(unit)"
database
rm "$home/calls"
upload production run2
if deploy production run2 RELOAD_FAIL=once; then
  fail "no old unit: deploy.sh went on after daemon-reload failed"
fi
[[ ! -e "$(unit)" ]] || fail "no old unit: the new unit was left installed: $(grep '^Image=' "$(unit)")"
[[ "$(grep ^systemctl "$home/calls")" == "$reload_start"$'\nsystemctl --user start voidmarch.service' ]] ||
  fail "no old unit: systemctl calls = '$(grep ^systemctl "$home/calls")', want is-active, stop, daemon-reload twice, start"
rm -rf "$home"

# A signal before the stop ends the deploy with the game as it was: nothing
# is stopped or started.
setup
upload production run1
deploy production run1 IMAGE="$old_image" || fail "production old: $(cat "$home/out")"
database
rm "$home/calls"
upload production run2
if deploy production run2 PULL_SIGNAL=TERM; then
  fail "a signal before the stop: deploy.sh went on"
fi
! grep -q '^systemctl' "$home/calls" || fail "a signal before the stop: systemctl ran: $(grep ^systemctl "$home/calls")"
grep -qx "Image=$old_image" "$(unit)" || fail "a signal before the stop: the unit changed"
[[ -z "$(copies)" ]] || fail "a signal before the stop: a copy was made: $(copies)"
[[ ! -e "$home/voidmarch-deploy/run2" ]] || fail "a signal before the stop: the upload was left behind"
rm -rf "$home"

# A preview's deploy that ends early never starts voidmarch.service, and
# keeps its unit.
for how in PULL_SIGNAL=TERM RELOAD_SIGNAL=TERM RELOAD_FAIL=once; do
  setup
  upload preview run1
  deploy preview run1 PR_NUMBER=534 IMAGE="$old_image" || fail "preview #534: $(cat "$home/out")"
  rm "$home/calls"
  upload preview run2
  if deploy preview run2 PR_NUMBER=534 "$how"; then
    fail "preview, $how: deploy.sh went on"
  fi
  ! grep -q '^systemctl --user start\|voidmarch\.service' "$home/calls" || fail "preview, $how: started or touched voidmarch.service: $(grep ^systemctl "$home/calls")"
  # Its unit stays, the new one once it is in place: a preview keeps a
  # failing unit installed.
  [[ -e "$(preview_unit 534)" ]] || fail "preview, $how: its unit was removed"
  case "$how" in
    RELOAD_*) grep -qx "Image=$image" "$(preview_unit 534)" || fail "preview, $how: its new unit was not kept: $(grep '^Image=' "$(preview_unit 534)")" ;;
  esac
  rm -rf "$home"
done

# A failed restart starts nothing and keeps the new unit: the restart has
# happened, so what follows is the new version's.
setup
upload production run1
deploy production run1 IMAGE="$old_image" || fail "production old: $(cat "$home/out")"
database
rm "$home/calls"
upload production run2
if deploy production run2 RESTART_FAIL=1; then
  fail "deploy.sh went on after the restart failed"
fi
want=$'systemctl --user is-active voidmarch.service\nsystemctl --user stop voidmarch.service\nsystemctl --user daemon-reload\nsystemctl --user restart voidmarch.service'
[[ "$(grep ^systemctl "$home/calls")" == "$want" ]] || fail "a failed restart: systemctl calls = '$(grep ^systemctl "$home/calls")', want '$want'"
grep -qx "Image=$image" "$(unit)" || fail "a failed restart took the new unit away"
rm -rf "$home"

# Once the new version is restarted, a failed health check starts nothing.
setup
upload production run1
deploy production run1 IMAGE="$old_image" || fail "production old: $(cat "$home/out")"
database
rm "$home/calls"
upload production run2
if deploy production run2 CURL_FAIL=1 HEALTH_TRIES=2; then
  fail "a server that never got healthy deployed"
fi
if grep -q '^systemctl --user start' "$home/calls"; then
  fail "a failed health check started the old version: $(grep ^systemctl "$home/calls")"
fi
grep -qx "Image=$image" "$(unit)" || fail "a failed health check took the new unit away"
rm -rf "$home"

# A version failing its migration restarts over and over (activating): it is
# stopped for the copy too, and started again when the copy fails.
setup
upload production run1
deploy production run1 IMAGE="$old_image" || fail "production old: $(cat "$home/out")"
database
rm "$home/calls"
upload production run2
deploy production run2 SYSTEMCTL_STATE=activating FAKE_NOW=20261217T120000Z || fail "production, activating: $(cat "$home/out")"
grep -q "^systemctl --user stop voidmarch.service" "$home/calls" || fail "an activating game was not stopped for the copy"
[[ "$(copies)" == "20261217T120000Z-$old_hex" ]] || fail "activating: copies = '$(copies)', want the copy named after run1's image"
rm "$home/calls"
upload production run3
if deploy production run3 SYSTEMCTL_STATE=activating CP_FAIL=1 IMAGE="$old_image"; then
  fail "deploy.sh went on after the copy failed, activating"
fi
if [[ "$(grep ^systemctl "$home/calls")" != $'systemctl --user is-active voidmarch.service\nsystemctl --user stop voidmarch.service\nsystemctl --user start voidmarch.service' ]]; then
  fail "after a failed copy, activating: systemctl calls = '$(grep ^systemctl "$home/calls")', want is-active, stop, start"
fi
rm -rf "$home"

# Every state of the game but inactive and failed may have the database open:
# stopped first. A state deploy.sh can't read ends it before the stop.
for state in active activating reloading deactivating inactive failed "" unknown; do
  setup
  upload production run1
  deploy production run1 IMAGE="$old_image" || fail "production old: $(cat "$home/out")"
  database
  rm "$home/calls"
  upload production run2
  case "$state" in
    inactive | failed)
      deploy production run2 SYSTEMCTL_STATE="$state" || fail "'$state': $(cat "$home/out")"
      ! grep -q "^systemctl --user stop" "$home/calls" || fail "'$state': the game was stopped"
      [[ -n "$(copies)" ]] || fail "'$state': no copy was made"
      ;;
    "" | unknown)
      if deploy production run2 SYSTEMCTL_STATE="$state"; then
        fail "'$state': deploy.sh went on without knowing whether the game runs"
      fi
      if grep -q "^systemctl --user stop\|^cp" "$home/calls"; then
        fail "'$state': deploy.sh stopped or copied: $(cat "$home/calls")"
      fi
      grep -qx "Image=$old_image" "$(unit)" || fail "'$state': the unit changed"
      [[ -z "$(ls -A "$home/data/backups" 2> /dev/null)" ]] || fail "'$state': something was left in ~/data/backups"
      grep -q "is-active" "$home/out" || fail "'$state': the error does not say what was asked: $(cat "$home/out")"
      ;;
    *)
      deploy production run2 SYSTEMCTL_STATE="$state" || fail "'$state': $(cat "$home/out")"
      grep -q "^systemctl --user stop" "$home/calls" || fail "'$state': the game was not stopped"
      [[ -n "$(copies)" ]] || fail "'$state': no copy was made"
      ;;
  esac
  rm -rf "$home"
done

# Test's old slot (#482, gone with #537): a pull request's unit can still be
# installed on test, on ~/data/preview. Its image never ran on main's
# database, so that copy is named unknown, and main's deploy removes what the
# slot left.
setup
upload test run1
deploy test run1 IMAGE="$old_image" || fail "test: $(cat "$home/out")"
database
sed -i.bak -e "s|^Image=.*|Image=ghcr.io/starquake/voidmarch@sha256:$(printf '%064d' 7)|" \
  -e 's|^Volume=%h/data/voidmarch:|Volume=%h/data/preview:|' "$(unit)" && rm "$(unit).bak"
mkdir -p "$home/data/preview" && touch "$home/data/preview/voidmarch.db"
echo 7 > "$home/.pr"
upload test run2
deploy test run2 FAKE_NOW=20261217T120000Z || fail "test after the slot: $(cat "$home/out")"
[[ "$(copies)" == 20261217T120000Z-unknown ]] || fail "test after the slot: copies = '$(copies)', want 20261217T120000Z-unknown"
[[ ! -e "$home/data/preview" && ! -e "$home/.pr" ]] || fail "main's deploy on test left the slot's ~/data/preview or ~/.pr"
grep -qx 'Volume=%h/data/voidmarch:/data:Z,U' "$(unit)" || fail "main's deploy did not put back test's unit"
[[ -e "$home/data/voidmarch/voidmarch.db" ]] || fail "main's deploy on test touched its database"
rm -rf "$home"

if [[ "$failed" -ne 0 ]]; then
  exit 1
fi
echo "deploy.sh: ok"
