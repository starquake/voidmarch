#!/usr/bin/env bash
# deploy_test.sh: runs deploy.sh in a temporary home against stub podman,
# systemctl, curl, flock, Quadlet, date and cp, and checks what it installs,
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
if [ "$2" = is-active ]; then
  echo "${SYSTEMCTL_STATE-active}"
  [ "${SYSTEMCTL_STATE-active}" = active ]
fi
STUB
  # FAKE_NOW sets the clock. A copy logs the image the installed unit holds at
  # that moment. CP_FAIL makes it fail after it wrote, like a full disk.
  cat > "$home/bin/date" <<STUB
#!/bin/sh
[ -z "\${FAKE_NOW:-}" ] || { echo "\$FAKE_NOW"; exit 0; }
exec "$real_date" "\$@"
STUB
  cat > "$home/bin/cp" <<STUB
#!/bin/sh
echo "cp unit=\$(sed -n 's/^Image=//p' "\$HOME/.config/containers/systemd/voidmarch.container" 2> /dev/null)" >> "\$HOME/calls"
if [ -n "\${CP_FAIL:-}" ]; then
  "$real_cp" "\$@"
  exit 1
fi
exec "$real_cp" "\$@"
STUB
  # The image is never here yet, so deploy.sh pulls it.
  cat > "$home/bin/podman" <<'STUB'
#!/bin/sh
echo "podman $*" >> "$HOME/calls"
[ "$1" != image ]
STUB
  printf '#!/bin/sh\nexit 0\n' > "$home/bin/curl"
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

# deploy ENV ID [VAR=value...]: runs the uploaded deploy.sh.
deploy() {
  local env="$1" id="$2"
  shift 2
  env HOME="$home" PATH="$home/bin:$PATH" XDG_RUNTIME_DIR="$home" QUADLET="$home/bin/quadlet" \
    HEALTH_SLEEP=0 DEPLOY_ENV="$env" DEPLOY_DIR="voidmarch-deploy/$id" IMAGE="$image" "$@" \
    sh "$home/voidmarch-deploy/$id/deploy.sh" > "$home/out" 2>&1
}

unit() {
  echo "$home/.config/containers/systemd/voidmarch.container"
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

# The preview handover: a pull request's database is its own, kept while the
# slot stays with it, emptied for another one; main's is never touched.
setup
upload test main1
deploy test main1 || fail "test: $(cat "$home/out")"
if ! grep -qx 'PublishPort=127.0.0.1:8123:8080' "$(unit)"; then
  fail "test's unit is not on port 8123"
fi
touch "$home/data/voidmarch/main-marker"
upload test-preview pr1
deploy test-preview pr1 PR_NUMBER=7 || fail "preview #7: $(cat "$home/out")"
if ! grep -qx 'Volume=%h/data/preview:/data:Z,U' "$(unit)"; then
  fail "the preview's unit does not mount ~/data/preview"
fi
if ! grep -qx 'PublishPort=127.0.0.1:8123:8080' "$(unit)"; then
  fail "the preview's unit is not on test's port 8123"
fi
[[ "$(cat "$home/.pr")" == 7 ]] || fail ".pr is not 7 after preview #7"
touch "$home/data/preview/pr-marker"
upload test-preview pr2
deploy test-preview pr2 PR_NUMBER=7 || fail "preview #7 again: $(cat "$home/out")"
[[ -e "$home/data/preview/pr-marker" ]] || fail "redeploying preview #7 emptied its database"
upload test-preview pr3
deploy test-preview pr3 PR_NUMBER=8 || fail "preview #8: $(cat "$home/out")"
[[ ! -e "$home/data/preview/pr-marker" ]] || fail "switching to preview #8 kept #7's database"
upload test main2
deploy test main2 || fail "test again: $(cat "$home/out")"
[[ ! -e "$home/.pr" ]] || fail "main's deploy left .pr"
[[ -e "$home/data/voidmarch/main-marker" ]] || fail "the previews touched main's database"
if ! grep -qx 'Volume=%h/data/voidmarch:/data:Z,U' "$(unit)"; then
  fail "main's deploy did not put back main's unit"
fi
upload test-preview pr4
if deploy test-preview pr4 PR_NUMBER=; then
  fail "a preview without PR_NUMBER deployed"
fi
rm -rf "$home"

# Development runs main only: a preview there is refused.
setup
upload development main1
deploy development main1 || fail "development: $(cat "$home/out")"
if ! grep -qx 'PublishPort=127.0.0.1:8122:8080' "$(unit)"; then
  fail "development's unit is not on port 8122"
fi
mkdir -p "$home/voidmarch-deploy/pr1"
cp "$here/deploy.sh" "$here/development.container" "$home/voidmarch-deploy/pr1/"
cp "$here/development.container" "$home/voidmarch-deploy/pr1/development-preview.container"
if deploy development-preview pr1 PR_NUMBER=7; then
  fail "deploy.sh accepted the old development-preview"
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

# The 5 newest copies are kept; nothing else in ~/data/backups is touched.
setup
upload production run1
deploy production run1 IMAGE="$old_image" || fail "production old: $(cat "$home/out")"
database
for t in 20250101T000000Z 20250201T000000Z 20250301T000000Z 20250401T000000Z 20250501T000000Z 20250601T000000Z; do
  mkdir -p "$home/data/backups/$t-$old_hex"
done
mkdir -p "$home/data/backups/by-hand"
touch "$home/data/backups/20240101T000000Z-file"
upload production run2
deploy production run2 FAKE_NOW=20261217T120000Z || fail "production, prune: $(cat "$home/out")"
want="20250301T000000Z-$old_hex
20250401T000000Z-$old_hex
20250501T000000Z-$old_hex
20250601T000000Z-$old_hex
20261217T120000Z-$old_hex"
[[ "$(copies)" == "$want" ]] || fail "after the prune: copies = '$(copies)', want the 5 newest"
[[ -d "$home/data/backups/by-hand" ]] || fail "the prune removed a folder not named like a copy"
[[ -f "$home/data/backups/20240101T000000Z-file" ]] || fail "the prune removed a file"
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

# A failed copy on test keeps the preview's slot; a game stopped by hand is
# not started again.
setup
upload test run1
deploy test run1 || fail "test: $(cat "$home/out")"
upload test-preview pr1
deploy test-preview pr1 PR_NUMBER=7 || fail "preview #7: $(cat "$home/out")"
database
rm "$home/calls"
upload test run2
if deploy test run2 CP_FAIL=1 SYSTEMCTL_STATE=inactive; then
  fail "test went on after the copy failed"
fi
[[ "$(cat "$home/.pr" 2> /dev/null)" == 7 ]] || fail "a failed copy on test emptied the preview's slot"
if grep -q "^systemctl --user st" "$home/calls"; then
  fail "a failed copy stopped or started a game that was not running"
fi
rm -rf "$home"

# On test, the unit can be a preview's, whose image never ran on main's
# database: that copy is named unknown. A preview's database is not copied.
setup
upload test run1
deploy test run1 IMAGE="$old_image" || fail "test: $(cat "$home/out")"
database
upload test-preview pr1
deploy test-preview pr1 PR_NUMBER=7 FAKE_NOW=20261217T110000Z || fail "preview #7: $(cat "$home/out")"
touch "$home/data/preview/voidmarch.db"
upload test-preview pr2
deploy test-preview pr2 PR_NUMBER=7 FAKE_NOW=20261217T113000Z || fail "preview #7 again: $(cat "$home/out")"
[[ -z "$(copies)" ]] || fail "a preview deploy made a copy: $(copies)"
upload test run2
deploy test run2 FAKE_NOW=20261217T120000Z || fail "test after a preview: $(cat "$home/out")"
[[ "$(copies)" == 20261217T120000Z-unknown ]] || fail "test after a preview: copies = '$(copies)', want 20261217T120000Z-unknown"
rm -rf "$home"

if [[ "$failed" -ne 0 ]]; then
  exit 1
fi
echo "deploy.sh: ok"
