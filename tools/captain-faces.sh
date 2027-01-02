#!/usr/bin/env bash
# Makes the boss captains' faces (#417) from two of Kenney's CC0 packs: a
# sheet of 50 px cells, one row per face (Kla'ed, Nairan, Nautolan, and the
# Battlecruiser's robot) and a column each for normal, scared and fallen.
# internal/web/static/assets/LICENSE.md has the packs. Needs ImageMagick 7.
#
#   tools/captain-faces.sh "<folder with the packs>" \
#     internal/web/static/assets/captains/faces.png
set -euo pipefail

packs=$1
out=$2
monster="$packs/Monster Builder Pack/PNG/Double"
robot="$packs/Toon Characters/Robot/PNG/Parts HD"
# The pack's pixels across a face.
size=376
cell=50
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# face NAME [PART X Y SCALE%]...: draws parts over each other, in order. A
# part's name ends in "<" to mirror it.
face() {
  local name=$1
  shift
  local args=()
  while (($# > 0)); do
    local part=$1 flop=()
    if [[ $part == *"<" ]]; then
      part=${part%<}
      flop=(-flop)
    fi
    args+=("(" "$part.png" ${flop[@]+"${flop[@]}"} -resize "$4%" ")" -geometry "+$2+$3" -composite)
    shift 4
  done
  # Darker, closer to the ships; hard edges, as pixel art has.
  magick -size "${size}x${size}" xc:none "${args[@]}" \
    -filter Box -resize "${cell}x${cell}" -channel A -threshold 50% +channel \
    -modulate 88,95 "$work/$name.png"
}

m=$monster
klaed=("$m/detail_red_horn_large<" 40 30 100 "$m/detail_red_horn_large" 256 30 100 "$m/body_redF" 18 33 100)
face klaed-0 "${klaed[@]}" "$m/eye_angry_red<" 64 112 102 "$m/eye_angry_red" 192 112 102 "$m/mouthF" 85 224 139
face klaed-1 "${klaed[@]}" "$m/eye_human_red" 48 96 112 "$m/eye_human_red" 186 96 112 "$m/mouthD" 104 254 125
face klaed-2 "${klaed[@]}" "$m/eye_dead" 78 124 145 "$m/eye_dead" 206 124 145 "$m/mouthJ" 102 246 120

nairan=("$m/detail_green_antenna_large<" 88 0 100 "$m/detail_green_antenna_large" 212 0 100 "$m/body_greenC" 47 62 100)
face nairan-0 "${nairan[@]}" "$m/eye_human_green" 74 120 90 "$m/eye_human_green" 187 120 90 \
  "$m/eyebrowA<" 77 76 114 "$m/eyebrowA" 188 76 114 "$m/mouth_closed_teeth" 115 254 110
face nairan-1 "${nairan[@]}" "$m/eye_human_green" 58 108 104 "$m/eye_human_green" 185 108 104 \
  "$m/mouthG" 143 250 90
face nairan-2 "${nairan[@]}" "$m/eye_dead" 88 138 130 "$m/eye_dead" 205 138 130 \
  "$m/mouth_closed_sad" 127 264 118

nautolan=("$m/detail_blue_ear_round<" -14 142 100 "$m/detail_blue_ear_round" 282 142 100 "$m/body_blueD" 14 70 100)
face nautolan-0 "${nautolan[@]}" "$m/eye_psycho_light" 86 60 160 "$m/mouth_closed_sad" 129 270 114
face nautolan-1 "${nautolan[@]}" "$m/eye_human" 72 36 182 "$m/mouthG" 145 282 86
face nautolan-2 "${nautolan[@]}" "$m/eye_dead" 120 94 215 "$m/mouth_closed_sad" 129 270 114

face robot-0 "$robot/head" 8 40 340
face robot-1 "$robot/headShock" 8 40 340
face robot-2 "$robot/headShock" 8 40 340 "$m/eye_dead" 134 165 170

mkdir -p "$(dirname "$out")"
rows=()
for fleet in klaed nairan nautolan robot; do
  rows+=("(" "$work/$fleet-0.png" "$work/$fleet-1.png" "$work/$fleet-2.png" +append ")")
done
magick "${rows[@]}" -append -strip -define png:compression-level=9 -colors 128 "PNG8:$out"
