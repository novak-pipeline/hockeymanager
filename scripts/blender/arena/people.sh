#!/bin/bash
# The whole cast: one Blender a person, a few at a time, then one file. About 20 minutes on a busy PC.
#   bash scripts/blender/arena/people.sh src/render3d/assets/people.bin [parts dir] [how many at once]
#   POSES=cross,xstand bash ... (same parts dir): those poses only, put into the parts that are there (two minutes)
set -e
here="$(cd "$(dirname "$0")" && pwd)"; out="$1"; tmp="${2:-$(mktemp -d)}"; many="${3:-6}"
blender="${BLENDER:-/c/Program Files/Blender Foundation/Blender 5.1/blender.exe}"
cast="$(python "$here/people_pack.py" --cast "$here/people.py")"
win() { command -v cygpath > /dev/null && cygpath -m "$1" || echo "$1"; }
mkdir -p "$tmp"
part="${POSES:+-some}.bin"; export blender here tmp part POSES; export -f win
echo "$cast" | tr ' ' '\n' | xargs -P "$many" -I{} bash -c 'nice -n 15 "$blender" -b --factory-startup -t 2 -P "$(win "$here/people.py")" -- --only {} ${POSES:+--poses $POSES} --out "$(win "$tmp/{}$part")" > "$tmp/{}.log" 2>&1'
[ -z "$POSES" ] || for k in $cast; do python "$here/people_pack.py" --splice "$tmp/$k.bin" "$tmp/$k-some.bin"; done
python "$here/people_pack.py" "$out" $(for k in $cast; do echo "$tmp/$k.bin"; done)
