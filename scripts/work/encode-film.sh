#!/usr/bin/env bash
# Encodes the Work section's footage for the web (public/work/film/).
# Usage: scripts/work/encode-film.sh <folder of masters: <slug>-desktop.mp4, <slug>-mobile.mp4>
# Each master becomes four files: AV1 and H.264, full size and -small (phones). Quality steps down
# until a file fits its budget, so one busy page can't make a project heavy.
set -euo pipefail
src=$1
out=$(cd "$(dirname "$0")/../.." && pwd)/public/work/film
export SVT_LOG=1

encode() { # master, output, size, budget in KB, codec
  local crfs args crf
  if [ "$5" = av1 ]; then
    crfs="50 54 58" args="-c:v libsvtav1 -preset 6 -g 480"
  else
    crfs="31 33 35 37" args="-c:v libx264 -preset veryslow"
  fi
  for crf in $crfs; do
    ffmpeg -nostdin -v error -y -i "$1" -an -vf "scale=$3:flags=lanczos" $args -crf "$crf" -pix_fmt yuv420p -movflags +faststart "$2"
    [ "$(stat -c%s "$2")" -le $(($4 * 1000)) ] && break
  done
  echo "$(basename "$2") crf $crf $(($(stat -c%s "$2") / 1000)) KB"
}

for master in "$src"/*-desktop.mp4; do
  name=$(basename "$master" .mp4)
  encode "$master" "$out/$name.av1.mp4" 1440:900 750 av1
  encode "$master" "$out/$name.mp4" 1440:900 850 h264
  encode "$master" "$out/$name-small.av1.mp4" 960:600 330 av1
  encode "$master" "$out/$name-small.mp4" 960:600 420 h264
done
for master in "$src"/*-mobile.mp4; do
  name=$(basename "$master" .mp4)
  encode "$master" "$out/$name.av1.mp4" 480:960 380 av1
  encode "$master" "$out/$name.mp4" 480:960 450 h264
  encode "$master" "$out/$name-small.av1.mp4" 360:720 230 av1
  encode "$master" "$out/$name-small.mp4" 360:720 280 h264
done
