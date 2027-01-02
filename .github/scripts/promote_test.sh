#!/usr/bin/env bash
# promote_test.sh: runs promote.sh against a stub docker and a stub cosign,
# which log their calls, and a stub git, which lists the repository's tags, and
# checks which tags each release gets.
set -uo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
sha="$(printf '%040d' 7)"
image=ghcr.io/starquake/voidmarch
digest="sha256:$(printf '%064d' 8)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/bin" "$work/repo"
# INSPECT_FAIL: main built no image for the commit. With --format, inspect
# prints its digest, or DIGEST.
cat > "$work/bin/docker" <<'STUB'
#!/bin/sh
echo "docker $*" >> "$CALLS"
[ "$3" = inspect ] || exit 0
[ -z "${INSPECT_FAIL:-}" ] || exit 1
[ "${5:-}" != --format ] || echo "${DIGEST-sha256:$(printf '%064d' 8)}"
STUB
# UNSIGNED: cosign finds no signature of main's CI on the image.
cat > "$work/bin/cosign" <<'STUB'
#!/bin/sh
echo "cosign $*" >> "$CALLS"
[ -z "${UNSIGNED:-}" ]
STUB
# The stub lists the tags in TAGS, one per line, as ls-remote does; GIT_FAIL
# makes it fail, like a lost connection.
cat > "$work/bin/git" <<'STUB'
#!/bin/sh
echo "git $*" >> "$CALLS"
[ -z "${GIT_FAIL:-}" ] || exit 128
for t in $TAGS; do
  printf '%s\trefs/tags/%s\n' "$(printf '%040d' 1)" "$t"
done
STUB
chmod +x "$work/bin/"*
failed=0

fail() {
  echo "FAIL: $*" >&2
  failed=1
}

# run VERSION TAG [VAR=value...]: promote.sh TAG in a checkout whose VERSION
# file says VERSION, run by bash or by the bash PROMOTE_BASH names
# (PROMOTE_BASH=/bin/bash, macOS's 3.2).
run() {
  local version="$1" tag="$2"
  shift 2
  : > "$work/calls"
  printf '%s\n' "$version" > "$work/repo/VERSION"
  (cd "$work/repo" && env PATH="$work/bin:$PATH" CALLS="$work/calls" IMAGE="$image" SHA="$sha" TAGS= "$@" \
    "${PROMOTE_BASH:-bash}" "$here/promote.sh" "$tag") > "$work/out" 2>&1
}

# created: the tags the run gave the image, sorted, on one line.
created() {
  grep '^docker buildx imagetools create' "$work/calls" |
    awk '{ for (i = 1; i < NF; i++) if ($i == "--tag") print $(i + 1) }' | sed "s|^$image:||" | sort | paste -sd ' ' -
}

# expect WANT VERSION TAG [VAR=value...]: promote.sh gives the image of
# main's commit the tags WANT ("1.1.0 1.1 latest", sorted).
expect() {
  local want="$1"
  shift
  if ! run "$@"; then
    fail "promote.sh $2 ($*) failed: $(cat "$work/out")"
    return
  fi
  [[ "$(created)" == "$want" ]] || fail "promote.sh $2 ($*): tags '$(created)', want '$want'"
  # The digest that was checked, not the tag, which could move in between.
  grep -q "^docker buildx imagetools create .* $image@$digest\$" "$work/calls" ||
    fail "promote.sh $2 ($*) did not retag main's image: $(cat "$work/calls")"
  grep -q "^docker buildx imagetools inspect $image:sha-$sha --format" "$work/calls" ||
    fail "promote.sh $2 ($*) did not look up the image of the tag's commit: $(cat "$work/calls")"
  grep -q "^cosign verify $image@$digest .*ci.*yml@refs/heads/main" "$work/calls" ||
    fail "promote.sh $2 ($*) did not check the signature: $(cat "$work/calls")"
}

# refuse VERSION TAG [VAR=value...]: promote.sh fails and tags nothing.
refuse() {
  if run "$@"; then
    fail "promote.sh $2 ($*) went on"
  fi
  ! grep -q '^docker buildx imagetools create' "$work/calls" || fail "promote.sh $2 ($*) tagged: $(cat "$work/calls")"
}

# A release candidate gets only its own tag.
expect "1.1.0-rc.1" 1.1.0 v1.1.0-rc.1 TAGS="v1.0.0 v1.1.0-rc.1 v2.0.0"
expect "1.1.0-rc.12" 1.1.0 v1.1.0-rc.12 TAGS="v1.0.0"

# The highest release gets latest and its short tag, also when CI runs on it
# again; one that is not in the list yet too.
expect "1.1 1.1.0 latest" 1.1.0 v1.1.0 TAGS="v1.0.0 v1.0.1 v1.1.0-rc.1 v1.1.0"
expect "1.1 1.1.0 latest" 1.1.0 v1.1.0 TAGS="v1.0.0"
expect "1.0 1.0.0 latest" 1.0.0 v1.0.0
# A newer release candidate holds nothing back.
expect "1.1 1.1.0 latest" 1.1.0 v1.1.0 TAGS="v1.1.0 v1.2.0-rc.1 v2.0.0-rc.1"

# CI again on an old release moves neither tag back.
expect "1.0.0" 1.0.0 v1.0.0 TAGS="v1.0.0 v1.0.1 v1.1.0"
expect "1.0 1.0.1" 1.0.1 v1.0.1 TAGS="v1.0.0 v1.0.1 v1.1.0"
expect "1.1.0" 1.1.0 v1.1.0 TAGS="v1.1.0 v1.1.1"
expect "1.1 1.1.1" 1.1.1 v1.1.1 TAGS="v1.1.0 v1.1.1 v2.0.0"

# Numbers compare as numbers, not as text.
expect "1.10 1.10.0 latest" 1.10.0 v1.10.0 TAGS="v1.9.5 v1.10.0"
expect "1.9 1.9.5" 1.9.5 v1.9.5 TAGS="v1.9.5 v1.10.0"
expect "10.0 10.0.0 latest" 10.0.0 v10.0.0 TAGS="v2.0.0 v9.9.9"
expect "2.0 2.0.0" 2.0.0 v2.0.0 TAGS="v2.0.0 v10.0.0"
expect "1.2 1.2.10 latest" 1.2.10 v1.2.10 TAGS="v1.2.9 v1.2.10"
expect "1.2.9" 1.2.9 v1.2.9 TAGS="v1.2.9 v1.2.10"

# Tags that aren't releases don't count.
expect "1.1 1.1.0 latest" 1.1.0 v1.1.0 TAGS="v9.0 v9.0.0x v09.0.0 release-9.0.0 v9.0.0^{} 9.0.0"

# A tag must match VERSION, a release candidate without its -rc.N. Nothing
# is looked up or tagged then.
refuse 1.0.0 v1.1.0
refuse 1.0.0 v1.1.0-rc.1
refuse 1.1.0-rc.1 v1.1.0-rc.1
refuse 1.1 v1.1.0
refuse "" v1.1.0
run 1.0.0 v1.1.0
grep -q "VERSION" "$work/out" || fail "a tag that doesn't match VERSION does not say so: $(cat "$work/out")"
[[ ! -s "$work/calls" ]] || fail "a tag that doesn't match VERSION ran: $(cat "$work/calls")"
rm "$work/repo/VERSION"
: > "$work/calls"
if (cd "$work/repo" && env PATH="$work/bin:$PATH" CALLS="$work/calls" IMAGE="$image" SHA="$sha" \
  "${PROMOTE_BASH:-bash}" "$here/promote.sh" v1.1.0) > "$work/out" 2>&1; then
  fail "promote.sh went on without a VERSION file"
fi

# Only vX.Y.Z and vX.Y.Z-rc.N are releases.
for tag in v1.1 v1.1.0-beta.1 v1.1.0-rc v1.1.0-rc.1x v01.1.0 1.1.0 v1.1.0.1 ""; do
  refuse 1.1.0 "$tag"
done

# No image from main for the commit, or no list of tags: nothing is tagged.
refuse 1.1.0 v1.1.0 INSPECT_FAIL=1
grep -q "sha-$sha" "$work/out" || fail "a missing image does not say which: $(cat "$work/out")"
# No signature of main's CI on it, as when a run stopped between the push and
# the signature: no tag moves, latest included, also for a release candidate.
for tag in v1.1.0 v1.1.0-rc.1; do
  refuse 1.1.0 "$tag" UNSIGNED=1
  grep -q "sha-$sha.* not signed" "$work/out" || fail "$tag on an unsigned image does not say so: $(cat "$work/out")"
done
refuse 1.1.0 v1.1.0 DIGEST=
refuse 1.1.0 v1.1.0 GIT_FAIL=1
refuse 1.1.0 v1.1.0 SHA=main
refuse 1.1.0 v1.1.0 IMAGE=

if [[ "$failed" -ne 0 ]]; then
  exit 1
fi
echo "promote.sh: ok"
