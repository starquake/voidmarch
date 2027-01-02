#!/usr/bin/env bash
# promote.sh TAG: from ci.yml's promote job, in a checkout of the tag, gives
# the image main built and signed for the tag's commit the release's tags.
# The signature binds to the digest, so the new tags carry it. It checks that
# signature first (verify-image.sh, as a deploy does) and tags that digest: a
# CI run that stopped between the push and the signature leaves an unsigned
# image, and then no tag moves, latest included (#668).
#
# It reads from its environment:
#   IMAGE   the image's name without a tag: ghcr.io/starquake/voidmarch
#   SHA     the tag's commit; main's image for it is IMAGE:sha-<SHA>
#
# TAG must match the checkout's VERSION file; a release candidate is
# compared without its -rc.N. A release candidate (vX.Y.Z-rc.N) gets only
# X.Y.Z-rc.N. A release (vX.Y.Z) gets X.Y.Z, X.Y only when it is the highest
# X.Y.* release, and latest only when it is the highest release of all, so CI
# run again on an old release moves neither back. The releases are the
# repository's vX.Y.Z tags on origin.
set -euo pipefail

die() {
  echo "error: $*" >&2
  exit 1
}

# newer A B C X Y Z: version A.B.C is higher than X.Y.Z.
newer() {
  if (($1 != $4)); then
    (($1 > $4))
    return
  fi
  if (($2 != $5)); then
    (($2 > $5))
    return
  fi
  (($3 > $6))
}

[[ $# -eq 1 ]] || die "usage: promote.sh TAG"
tag="$1"
[[ -n "${IMAGE:-}" ]] || die "IMAGE is not set"
[[ "${SHA:-}" =~ ^[0-9a-f]{40}$ ]] || die "SHA is not a full commit sha: '${SHA:-}'"

num='(0|[1-9][0-9]*)'
[[ "$tag" =~ ^v$num\.$num\.$num(-rc\.$num)?$ ]] ||
  die "'$tag' is not a release tag (vX.Y.Z) or a release candidate tag (vX.Y.Z-rc.N)"
major="${BASH_REMATCH[1]}"
minor="${BASH_REMATCH[2]}"
patch="${BASH_REMATCH[3]}"
rc="${BASH_REMATCH[5]}"
version="$major.$minor.$patch"

[[ -f VERSION ]] || die "no VERSION file in the checkout of $tag"
file_version="$(cat VERSION)"
if [[ "$file_version" != "$version" ]]; then
  die "$tag is version $version, but VERSION at its commit says '$file_version'. Change VERSION to $version on main first, then tag that commit."
fi

src="$IMAGE:sha-$SHA"
if ! docker buildx imagetools inspect "$src" > /dev/null 2>&1; then
  die "$src not found; tag a commit that main built"
fi
if ! verified="$("$(dirname "$0")/verify-image.sh" "$src")"; then
  die "$src is not signed by main's CI, or its signature could not be checked; no tag was moved"
fi
signed="$IMAGE@${verified#digest=}"

if [[ -n "$rc" ]]; then
  tags=("$IMAGE:$version-rc.$rc")
else
  tags=("$IMAGE:$version")
  refs="$(git ls-remote --tags --refs origin)" || die "could not list the tags on origin"
  highest=true
  highest_in_minor=true
  while read -r _ ref; do
    [[ "$ref" =~ ^refs/tags/v$num\.$num\.$num$ ]] || continue
    if newer "${BASH_REMATCH[1]}" "${BASH_REMATCH[2]}" "${BASH_REMATCH[3]}" "$major" "$minor" "$patch"; then
      highest=false
      if [[ "${BASH_REMATCH[1]}.${BASH_REMATCH[2]}" == "$major.$minor" ]]; then
        highest_in_minor=false
      fi
    fi
  done <<< "$refs"
  if [[ "$highest_in_minor" == true ]]; then
    tags+=("$IMAGE:$major.$minor")
  else
    echo "$IMAGE:$major.$minor stays: a higher $major.$minor release has it."
  fi
  if [[ "$highest" == true ]]; then
    tags+=("$IMAGE:latest")
  else
    echo "$IMAGE:latest stays: a higher release has it."
  fi
fi

args=()
for t in "${tags[@]}"; do
  echo "Tagging $src as $t."
  args+=(--tag "$t")
done
docker buildx imagetools create "${args[@]}" "$signed"
