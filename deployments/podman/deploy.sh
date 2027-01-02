# shellcheck shell=sh
# deploy.sh runs on the server as the environment's own user (voidmarch-<env>,
# rootless Podman, lingering on), started by .github/scripts/deploy-ssh.sh,
# which has copied this script and the environment's unit into ~/$DEPLOY_DIR,
# a folder of the run's own. It reads:
#   DEPLOY_ENV     production, staging, test, development or preview
#   DEPLOY_DIR     that folder, under the home: voidmarch-deploy/<id>
#   IMAGE          the image pinned to its digest: ghcr.io/...@sha256:...
#   PR_NUMBER      the pull request, 100 to 9999, for preview
#   RELEASE_TAG    the tag staging or production deploys, vX.Y.Z or
#                  vX.Y.Z-rc.N, or empty
#   DEPLOY_ACTION  deploy, or remove (a preview only; needs no IMAGE or unit)
#
# It checks the unit with the server's own Quadlet, pulls the image, stops the
# game and copies ~/data/voidmarch to ~/data/backups/<UTC time>-<old digest>
# (not for a preview), keeps the newest and the oldest copy of each of the 5
# newest digests, installs the unit as
# ~/.config/containers/systemd/voidmarch.container, restarts voidmarch.service and waits until the server answers on its port.
# If the deploy ends before that restart (a failure, a cancel or a lost
# connection), it puts the old unit back if the new one was already in place,
# and starts the game again if it stopped it. If putting the old unit back
# fails, the game stays stopped.
# A server that is not healthy after the restart stays as it is. The run's
# folder is removed in any case.
#
# A preview (#537) is voidmarch-pr-<n>.container and .service, on port
# 20000 + <n>, where the server's Caddy site for pr-<n> looks, with its own
# database, ~/data/pr-<n>. At most MAX_PREVIEWS run: a new one first removes
# the one deployed longest ago. A preview that fails its health check is not
# stopped: its unit stays installed, restarting, and counts toward that
# limit until its next deploy or its removal.
# POSIX sh: the login shell is the server's.
set -eu
set -f

HEALTH_TRIES="${HEALTH_TRIES:-36}"
HEALTH_SLEEP="${HEALTH_SLEEP:-5}"
UNITS="$HOME/.config/containers/systemd"
DATA="$HOME/data"
BACKUPS="$DATA/backups"
KEEP_VERSIONS=5
# <UTC time>-<digest>: sorted by name, the newest copy comes last.
COPY_GLOB='[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]T[0-9][0-9][0-9][0-9][0-9][0-9]Z-*'
QUADLET="${QUADLET:-/usr/libexec/podman/quadlet}"
MAX_PREVIEWS=10

die() {
  echo "error: $*" >&2
  exit 1
}

# old_digest prints the digest of the image that last ran on ~/data/voidmarch,
# or unknown: on test the installed unit can still be a pull request's from
# test's old slot (#482), on its own data.
old_digest() {
  installed="$UNITS/voidmarch.container"
  d=""
  if grep -q '^Volume=%h/data/voidmarch:' "$installed" 2> /dev/null; then
    d="$(sed -n 's/^Image=.*@sha256:\([0-9a-f]\{64\}\)$/\1/p' "$installed")"
  fi
  echo "${d:-unknown}"
}

# prune_copies COPY keeps the newest and the oldest copy of each digest, for the
# KEEP_VERSIONS digests with the newest copies: at most two each, so failed
# deploys of one version never push out the copy from before it. The oldest is
# the good one when someone went back to a version without putting its copy
# back: the next deploy's copy has the same digest (#668). It never removes
# COPY, and removes nothing in ~/data/backups that is not named like a copy.
prune_copies() {
  find "$BACKUPS" -mindepth 1 -maxdepth 1 -type d -name "$COPY_GLOB" > "$tmp/copies" || return 1
  # Newest first: the first copy of a digest is its newest. A later one is held
  # as its oldest so far, and dropped when an older one comes. The digest (or
  # unknown) follows the 16 characters of the time and a dash.
  LC_ALL=C sort -r "$tmp/copies" | awk -v keep="$KEEP_VERSIONS" '{
    name = $0
    sub(/.*\//, "", name)
    version = substr(name, 18)
    if (!(version in rank)) {
      rank[version] = ++versions
      if (rank[version] > keep) print
    } else if (rank[version] > keep) {
      print
    } else {
      if (version in oldest) print oldest[version]
      oldest[version] = $0
    }
  }' > "$tmp/drop" || return 1
  while IFS= read -r copy; do
    # Never the copy just made: with the server's clock behind, it isn't the newest.
    [ "$copy" != "$1" ] || continue
    rm -rf "$copy" || return 1
  done < "$tmp/drop"
}

# clear_leftovers removes the folders a killed deploy left: its own under the
# home and a half copy. Holding the lock, no other deploy is using them.
clear_leftovers() {
  # Only names mktemp makes from the templates below, .deploy.XXXXXX and .copy.XXXXXX.
  find "$HOME" -mindepth 1 -maxdepth 1 -type d -name '.deploy.??????' -exec rm -rf {} + || true
  if [ -d "$BACKUPS" ]; then
    find "$BACKUPS" -mindepth 1 -maxdepth 1 -type d -name '.copy.??????' -exec rm -rf {} + || true
  fi
}

# remove_preview N stops pull request N's preview and removes its unit,
# database and image.
remove_preview() {
  name="voidmarch-pr-$1"
  if [ ! -e "$UNITS/$name.container" ] && [ ! -e "$DATA/pr-$1" ]; then
    echo "Pull request #$1 has no preview: nothing to remove."
    return 0
  fi
  if [ -e "$UNITS/$name.container" ]; then
    preview_image="$(sed -n 's/^Image=//p' "$UNITS/$name.container")"
    # A unit systemd never loaded can't be stopped, but isn't running either.
    if ! systemctl --user stop "$name.service" && systemctl --user is-active --quiet "$name.service"; then
      die "could not stop $name.service; nothing was removed"
    fi
    rm -f "$UNITS/$name.container"
    systemctl --user daemon-reload
    # Another preview may run the same image: then it stays.
    if [ -n "$preview_image" ]; then
      podman image rm "$preview_image" > /dev/null 2>&1 || true
    fi
  fi
  # :U gave the files to the image's user, which a PR's image may change to
  # one of this user's subordinate ids: only its user namespace removes them.
  podman unshare rm -rf "$DATA/pr-$1"
  echo "Removed the preview of pull request #$1."
}

# make_room removes the previews deployed longest ago until fewer than
# MAX_PREVIEWS are left. Each unit says when it was deployed; one that
# doesn't (installed by hand) goes first, in any locale.
make_room() {
  [ -d "$UNITS" ] || return 0
  while :; do
    find "$UNITS" -mindepth 1 -maxdepth 1 -type f -name 'voidmarch-pr-*.container' > "$tmp/previews"
    [ "$(($(wc -l < "$tmp/previews")))" -ge "$MAX_PREVIEWS" ] || return 0
    while IFS= read -r f; do
      n="${f##*/voidmarch-pr-}"
      printf '%s %s\n' "$(sed -n 's/^# Deployed at //p' "$f")" "${n%.container}"
    done < "$tmp/previews" | LC_ALL=C sort | head -n 1 | awk '{ print $NF }' > "$tmp/oldest"
    oldest="$(cat "$tmp/oldest")"
    case "$oldest" in
      "" | *[!0-9]*) die "can't tell which preview to remove: '$oldest'" ;;
    esac
    remove_preview "$oldest"
  done
}

# finish runs however deploy.sh ends. A game it stopped whose new version
# was not started yet starts again, as it was before the deploy.
finish() {
  trap '' HUP INT PIPE TERM
  # A new unit in place but not restarted goes back out, so the old version
  # starts (now, or at the next boot) and the next deploy names its copy
  # after it.
  restored=true
  if [ "$new_unit_in" = true ]; then
    if [ -n "$old_unit" ]; then
      { mv -f "$old_unit" "$UNITS/$installed" && chmod 644 "$UNITS/$installed"; } || restored=false
    else
      rm -f "$UNITS/$installed" || restored=false
    fi
    if [ "$restored" = true ]; then
      systemctl --user daemon-reload > /dev/null 2>&1 || restored=false
    fi
    if [ "$restored" = false ]; then
      echo "error: the deploy ended early, and the old unit could not be put back or loaded" >&2 || true
    fi
  fi
  if [ "$start_again" = true ]; then
    # The connection may be gone, and stderr with it: nothing stops the start.
    if [ "$restored" = true ] && systemctl --user start voidmarch.service > /dev/null 2>&1; then
      echo "The deploy ended early: the game was started again on its old version." >&2 || true
    else
      echo "error: the deploy ended early, and the game did not start again" >&2 || true
    fi
  fi
  rm -rf "$SRC" ${tmp:+"$tmp"} ${part:+"$part"}
}

# on_signal STATUS ends deploy.sh through finish. A write to a lost
# connection while it exits (bash flushes what it holds) must not stop it.
on_signal() {
  trap '' HUP INT PIPE TERM
  exit "$1"
}

# Only a run's own folder, so the trap below never removes anything else.
case "${DEPLOY_DIR:-}" in
  voidmarch-deploy/*) ;;
  *) die "DEPLOY_DIR is not voidmarch-deploy/<id>: '${DEPLOY_DIR:-}'" ;;
esac
case "${DEPLOY_DIR#voidmarch-deploy/}" in
  "" | *[!A-Za-z0-9-]*) die "DEPLOY_DIR is not voidmarch-deploy/<id>: '$DEPLOY_DIR'" ;;
esac
SRC="$HOME/$DEPLOY_DIR"
start_again=false
new_unit_in=false
old_unit=""
tmp=""
part=""
trap finish EXIT
# A cancel or a lost connection ends it through finish too.
trap 'on_signal 129' HUP
trap 'on_signal 130' INT
trap 'on_signal 141' PIPE
trap 'on_signal 143' TERM

action="${DEPLOY_ACTION:-deploy}"
case "$action" in
  deploy | remove) ;;
  *) die "DEPLOY_ACTION is not deploy or remove: '$action'" ;;
esac
case "${DEPLOY_ENV:-}" in
  production | staging | test | development)
    [ "$action" = deploy ] || die "only a preview is removed, not $DEPLOY_ENV"
    unit="$DEPLOY_ENV.container"
    installed=voidmarch.container
    service=voidmarch.service
    ;;
  preview)
    # The names the server's Caddy site takes: pr-100 to pr-9999.
    case "${PR_NUMBER:-}" in
      [1-9][0-9][0-9] | [1-9][0-9][0-9][0-9]) ;;
      *) die "PR_NUMBER is not a number from 100 to 9999: '${PR_NUMBER:-}'" ;;
    esac
    unit=preview.container
    installed="voidmarch-pr-$PR_NUMBER.container"
    service="voidmarch-pr-$PR_NUMBER.service"
    ;;
  *) die "DEPLOY_ENV is not production, staging, test, development or preview: '${DEPLOY_ENV:-}'" ;;
esac
# Each environment is its own user: a key or secret mixed up between
# environments must not change another one.
user="$(id -un)"
[ "$user" = "voidmarch-$DEPLOY_ENV" ] || die "deploy.sh runs as '$user', not voidmarch-$DEPLOY_ENV; nothing was changed"
if [ "$action" = deploy ]; then
  case "${IMAGE:-}" in
    ghcr.io/*@sha256:*) ;;
    *) die "IMAGE is not ghcr.io/...@sha256:...: '${IMAGE:-}'" ;;
  esac
  digest="${IMAGE#*@sha256:}"
  [ "${#digest}" -eq 64 ] || die "IMAGE has no sha256 digest: '$IMAGE'"
  case "$digest${IMAGE%%@*}" in
    *[!a-z0-9./_-]*) die "IMAGE holds an unexpected character: '$IMAGE'" ;;
  esac
  [ -f "$SRC/$unit" ] || die "$SRC/$unit is missing"
  case "${RELEASE_TAG:-}" in
    "") ;;
    *[!v0-9.rc-]*) die "RELEASE_TAG is not vX.Y.Z or vX.Y.Z-rc.N: '$RELEASE_TAG'" ;;
    *)
      printf '%s\n' "$RELEASE_TAG" | grep -Eqx 'v[0-9]+\.[0-9]+\.[0-9]+(-rc\.[0-9]+)?' ||
        die "RELEASE_TAG is not vX.Y.Z or vX.Y.Z-rc.N: '$RELEASE_TAG'"
      ;;
  esac
fi

: "${XDG_RUNTIME_DIR:=/run/user/$(id -u)}"
export XDG_RUNTIME_DIR
cd "$HOME"
# A deploy waits for the one running (all previews share one user).
exec 9> .deploy.lock
flock -w 900 9
# A run whose deploy never started leaves its upload; none is a day old.
find "$HOME/voidmarch-deploy" -mindepth 1 -maxdepth 1 -type d -mmin +1440 -exec rm -rf {} + 2> /dev/null || true
clear_leftovers

umask 077
tmp="$(mktemp -d "$HOME/.deploy.XXXXXX")"
mkdir "$tmp/units"

if [ "$action" = remove ]; then
  remove_preview "$PR_NUMBER"
  exit 0
fi

grep -qx 'Image=@IMAGE@' "$SRC/$unit" || die "no Image=@IMAGE@ in $unit"
if [ "$DEPLOY_ENV" = preview ]; then
  sed -e "s|^Image=@IMAGE@\$|Image=$IMAGE|" -e "s|@PR@|$PR_NUMBER|g" -e "s|@PORT@|$((20000 + PR_NUMBER))|g" \
    "$SRC/$unit" > "$tmp/units/$installed"
  echo "# Deployed at $(date -u +%Y%m%dT%H%M%SZ)" >> "$tmp/units/$installed"
else
  sed "s|^Image=@IMAGE@\$|Image=$IMAGE|" "$SRC/$unit" > "$tmp/units/$installed"
fi
# The server shows where it runs as its version (#442).
grep -qx '\[Container\]' "$tmp/units/$installed" || die "no [Container] section in $unit"
awk -v env="$DEPLOY_ENV" -v pr="${PR_NUMBER:-}" -v tag="${RELEASE_TAG:-}" '
  { print }
  $0 == "[Container]" {
    print "Environment=DEPLOY_ENV=" env
    if (env == "preview") print "Environment=PR_NUMBER=" pr
    if (tag != "") print "Environment=RELEASE_TAG=" tag
  }' "$tmp/units/$installed" > "$tmp/deployed.container"
mv -f "$tmp/deployed.container" "$tmp/units/$installed"
if grep -q '@[A-Z_]*@' "$tmp/units/$installed"; then
  die "$unit has a value deploy.sh does not fill in"
fi
port="$(sed -n 's/^PublishPort=127\.0\.0\.1:\([0-9]*\):8080$/\1/p' "$tmp/units/$installed")"
[ -n "$port" ] || die "no PublishPort=127.0.0.1:<port>:8080 in $unit"
# The server's Podman must accept the unit before anything else happens.
if ! QUADLET_UNIT_DIRS="$tmp/units" "$QUADLET" -dryrun -user > "$tmp/quadlet.out" 2>&1; then
  cat "$tmp/quadlet.out" >&2
  die "this server's Quadlet rejects the unit; nothing was changed"
fi

# Public on GHCR: pulled without a login. Already here (a redeploy): no pull.
if ! podman image exists "$IMAGE"; then
  podman pull --quiet "$IMAGE" > /dev/null
fi

# A copy of the database from before this deploy, with the game stopped so the
# SQLite file and its WAL agree (#420). A preview's is thrown away anyway.
if [ "$DEPLOY_ENV" != preview ] && [ -n "$(ls -A "$DATA/voidmarch" 2> /dev/null)" ]; then
  name="$(date -u +%Y%m%dT%H%M%SZ)-$(old_digest)"
  mkdir -p "$BACKUPS"
  [ ! -e "$BACKUPS/$name" ] || die "$BACKUPS/$name already exists; nothing was changed"
  # Named unlike a copy until it is whole, so a half copy is never kept as one.
  part="$(mktemp -d "$BACKUPS/.copy.XXXXXX")"
  # A version failing its migration restarts over and over: activating, not active.
  state="$(systemctl --user is-active voidmarch.service || true)"
  case "$state" in
    # Not started again at the end: a rollback stops it on purpose.
    inactive | failed) ;;
    active | activating | reloading | deactivating)
      start_again=true
      systemctl --user stop voidmarch.service
      ;;
    *) die "systemctl --user is-active voidmarch.service says '$state': the database may be in use, so nothing was changed" ;;
  esac
  if ! cp -a "$DATA/voidmarch" "$part/voidmarch" || ! mv "$part/voidmarch" "$BACKUPS/$name"; then
    die "could not copy ~/data/voidmarch to $BACKUPS/$name; the unit was not changed"
  fi
  echo "Copied the database to $BACKUPS/$name."
  if ! prune_copies "$BACKUPS/$name"; then
    echo "warning: could not remove the old copies in $BACKUPS" >&2
  fi
fi

# The database. A preview's is its own and stays through its redeploys.
case "$DEPLOY_ENV" in
  preview)
    if [ ! -e "$UNITS/$installed" ]; then
      make_room
    fi
    mkdir -p "$DATA/pr-$PR_NUMBER"
    ;;
  test)
    # What test's old pull request slot left (#482, gone with #537); a PR's
    # image wrote it, so it may be a subordinate id's, as in remove_preview.
    if [ -e "$DATA/preview" ]; then
      podman unshare rm -rf "$DATA/preview"
    fi
    rm -f .pr
    mkdir -p "$DATA/voidmarch"
    ;;
  *)
    mkdir -p "$DATA/voidmarch"
    ;;
esac

replaced_image="$(sed -n 's/^Image=//p' "$UNITS/$installed" 2> /dev/null || true)"
mkdir -p "$UNITS"
chmod 644 "$tmp/units/$installed"
# Kept for finish, which puts it back if the deploy ends before the restart.
# Not a preview's: a preview keeps a failing unit installed anyway.
if [ "$DEPLOY_ENV" != preview ]; then
  if [ -e "$UNITS/$installed" ]; then
    cat "$UNITS/$installed" > "$tmp/replaced.container"
    old_unit="$tmp/replaced.container"
  fi
  new_unit_in=true
fi
mv -f "$tmp/units/$installed" "$UNITS/$installed"
systemctl --user daemon-reload
# The new version starts now: what happens next is its own.
new_unit_in=false
start_again=false
systemctl --user restart "$service"

i=0
until curl -fsS --max-time 5 "http://127.0.0.1:$port/healthz" > /dev/null 2>&1; do
  i=$((i + 1))
  if [ "$i" -ge "$HEALTH_TRIES" ]; then
    systemctl --user status "$service" --no-pager --lines=0 >&2 || true
    die "the server is not healthy on 127.0.0.1:$port after $((HEALTH_TRIES * HEALTH_SLEEP))s: journalctl --user -u ${service%.service} on the server"
  fi
  sleep "$HEALTH_SLEEP"
done
echo "Voidmarch $DEPLOY_ENV is healthy on 127.0.0.1:$port ($IMAGE)."
# Only a preview's: an environment's rollback may want its old image.
# Another preview may still run it: then it stays.
if [ "$DEPLOY_ENV" = preview ] && [ -n "$replaced_image" ] && [ "$replaced_image" != "$IMAGE" ]; then
  podman image rm "$replaced_image" > /dev/null 2>&1 || true
fi
