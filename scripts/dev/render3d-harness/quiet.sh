#!/bin/bash
# The speed measurements of a quiet window, one job a call; each takes both render slots and gives them back. Silent.
#   bash scripts/dev/render3d-harness/quiet.sh serve                 start the servers that are not up (needs no slot)
#   bash scripts/dev/render3d-harness/quiet.sh cost [rounds]         frame cost: now, 174a0749 and b2161f61 taking turns
#   bash scripts/dev/render3d-harness/quiet.sh freeze [runs]         a step down the quality ladder, several times
#   bash scripts/dev/render3d-harness/quiet.sh modest [more args]    every quality step on a slower processor and card
#   bash scripts/dev/render3d-harness/quiet.sh stop                  stop the servers `serve` started, and only those
# Each commit is served from a fixed export in build/next-level/4 (git archive plus the owner's assets, never in git).
cd "$(dirname "$0")/../../.." || exit 1
export PATH="/c/Program Files/nodejs:$PATH"
ROOT="K:/Hockey Game"; OUT="$ROOT/build/next-level/4"; H=scripts/dev/render3d-harness
NOW=${NOW_PORT:-5254}
SERVED="5204:serve-174a 5244:serve-b216 5254:serve-now"
up() { curl -s -o /dev/null -m 60 "http://localhost:$1/main.ts"; }
case "$1" in
serve)
  for s in $SERVED; do P=${s%%:*}; D="$OUT/${s#*:}"
    if up $P; then echo "$P is up already"; continue; fi
    (cd "$D" && HARNESS_CACHE=quiet-$P HARNESS_NO_HMR=1 nohup node "$ROOT/node_modules/vite/bin/vite.js" --config $H/vite.config.mjs --port $P --strictPort > "$OUT/quiet-$P.log" 2>&1 &)
    for i in $(seq 1 20); do up $P && break; sleep 1; done
    netstat -ano | grep ":$P .*LISTEN" | awk '{print $NF}' | head -1 > "$OUT/quiet-$P.pid"
    up $P && echo "$P serves $(cat "$D/COMMIT" 2>/dev/null)" || echo "$P did not start: $OUT/quiet-$P.log"
  done; exit ;;
stop)
  for f in "$OUT"/quiet-*.pid; do [ -f "$f" ] || continue; P=${f##*quiet-}; P=${P%.pid}; O=$(tr -d '\r\n' < "$f")
    powershell -NoProfile -Command "\$p=Get-CimInstance Win32_Process -Filter 'ProcessId=$O'; if(\$p -and \$p.CommandLine -match '--port $P'){Stop-Process -Id $O -Force; '$P stopped'}"; rm -f "$f"; done; exit ;;
cost | freeze | modest) ;;
*) sed -n 2,9p "$0"; exit 1 ;;
esac
for s in $SERVED; do up ${s%%:*} || { echo "${s%%:*} is not up: run quiet.sh serve first"; exit 1; }; done
# both slots or none: holding one while waiting would block everybody
A="$ROOT/build/render-lock"; B="$ROOT/build/render-lock-2"; ME="quiet.sh $1 $$"
free() { for d in "$A" "$B"; do [ "$(cat "$d/owner.txt" 2>/dev/null)" = "$ME" ] && rm -f "$d/owner.txt" && rmdir "$d"; done; }
trap free EXIT; trap 'exit 1' INT TERM
got=
for i in $(seq 1 60); do
  mkdir "$A" 2>/dev/null && { echo "$ME" > "$A/owner.txt"; mkdir "$B" 2>/dev/null && { echo "$ME" > "$B/owner.txt"; got=1; break; }; free; }
  sleep 2
done
[ -n "$got" ] || { echo "a render slot is taken: $(cat "$A/owner.txt" "$B/owner.txt" 2>/dev/null)"; exit 1; }
LOG="$OUT/quiet-$1-$(date +%m%d-%H%M).log"; T0=$SECONDS
{ echo "$1, now = $(cat "$OUT/serve-now/COMMIT"), $(date '+%Y-%m-%d %H:%M')"
  nvidia-smi --query-gpu=name,clocks.gr,utilization.gpu --format=csv,noheader
  case "$1" in
  cost) for v in broadcast follow; do for t in 82 1100; do echo "-- $v camera, second $t"
      node $H/perf-ab.mjs "now:port=$NOW" "174a0749:port=5204" "b2161f61:port=5244" --style=tvBroadcast --seed=3 --cam=$v --at=$t --rounds=${2:-6}; done; done ;;
  freeze) for i in $(seq 1 ${2:-3}); do echo "-- run $i"; R3D_PORT=$NOW node $H/step-freeze.mjs; done ;;
  modest) shift; R3D_PORT=$NOW node $H/modest-pc.mjs "$@" ;;
  esac
  echo "took $((SECONDS - T0)) s"; } 2>&1 | tee "$LOG"
echo "$LOG"
