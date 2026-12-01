#!/usr/bin/env bash
# Where the patch gate's toggle spends the UI thread (ADR 0004 D4): the gate's two APKs built
# PROFILEABLE=1 (scripts/vm-gate-android.sh), each in turn installed, compiled as the gate compiles it
# (speed-profile), opened on Settings and sampled by simpleperf (the app only, cpu-clock at 4 kHz)
# while 20 taps toggle the switch 1.2 s apart, as bench/native/toggle.sh taps it. Per arm: samples by
# thread and by symbol on the main thread (R8's names; `vm-gate-perf-report.py` maps them back).
#   [DEV=pixel-8a] [ROUNDS=2] [TX=810 TY=2295] scripts/vm-gate-perf-device.sh <store apk> <patched apk> <out dir>
# By the device lane's rules: the 8a leased first; only `so.oxy.bloom.vmbench`, absent before and
# verified gone after; the owner's apps (`org.mention*`, `earth.mention*`) recorded with their version
# and update time before and after and left as they were; perf data in /data/local/tmp/vmbench-perf,
# created only when absent and deleted afterwards; no setting changed; arms start under COOL.
set -euo pipefail
STORE=$1 PATCHED=$2 OUT=$3
ID=so.oxy.bloom.vmbench
D=/data/local/tmp/vmbench-perf
H() { hangar adb "${DEV:-pixel-8a}" "$@"; }
mkdir -p "$OUT"
owners() {
  for p in $(H shell pm list packages | tr -d '\r' | grep -E 'package:(org|earth)\.mention' | sed 's/^package://' | sort); do
    echo "$p $(H shell dumpsys package "$p" | tr -d '\r' | grep -E 'versionCode|lastUpdateTime' | tr -s ' ' | tr '\n' ' ')"
  done
}
owners > "$OUT/mention-before.txt"
if H shell pm list packages "$ID" | grep -q "$ID"; then echo "$ID is already installed: refusing" >&2; exit 1; fi
if H shell ls -d "$D" 2>/dev/null | grep -q vmbench-perf; then echo "$D exists: refusing" >&2; exit 1; fi
UIXML=$(H shell 'test -e /sdcard/ui.xml && echo 1 || echo 0' | tr -d '\r')
cleanup() {
  H shell rm -rf "$D" >/dev/null 2>&1 || true
  H uninstall "$ID" >/dev/null 2>&1 || true
  [ "$UIXML" = 0 ] && H shell rm -f /sdcard/ui.xml >/dev/null 2>&1 || true
}
trap cleanup EXIT
H shell mkdir "$D"
# Someone using the phone by hand stops the run (the device lane's rule, 2026-12-01): before each
# launch, the focused window must be the bench's, the launcher's, or none.
manual() {
  local f; f=$(H shell dumpsys window 2>/dev/null | tr -d '\r' | grep -m1 -E 'mCurrentFocus=' || true)
  case "$f" in
    *so.oxy.bloom.vmbench*|*launcher*|*Launcher*|*"=null"*|"") return 0 ;;
  esac
  echo "MANUAL INPUT? focus is: $f; stopping" | tee -a "$1" >&2
  exit 3
}
TX=${TX:-810} TY=${TY:-2295}
arm() { # <arm> <apk> <round>
  local name=$1-r$3
  while true; do
    t=$(H shell dumpsys battery | awk '/temperature/ {print $2}' | tr -d '\r')
    [ "${t:-999}" -lt "${COOL:-380}" ] && break
    echo "battery $t: waiting to cool"; sleep 30
  done
  echo "$name: battery $t" | tee -a "$OUT/temps.txt"
  manual "$OUT/manual.txt"
  H uninstall "$ID" >/dev/null 2>&1 || true
  H install -r "$2" | tail -1
  H shell am start -n "$ID/.MainActivity" >/dev/null; sleep 10; H shell am force-stop "$ID"
  H shell cmd package compile -m speed-profile -f "$ID" | tail -1
  H shell am start -n "$ID/.MainActivity" >/dev/null; sleep 4
  H shell input tap "$TX" "$TY"; sleep 2
  H shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
  b=$(H shell cat /sdcard/ui.xml | tr -d '\r' | grep -oE 'checkable="true"[^>]*bounds="\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]"' | sed -n 2p | grep -oE '\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]' | grep -oE '[0-9]+' | tr '\n' ' ')
  set -- $b
  [ $# -eq 4 ] || { echo "$name: no switch found" >&2; return; }
  local x=$(( ($1 + $3) / 2 )) y=$(( ($2 + $4) / 2 ))
  local pid; pid=$(H shell pidof "$ID" | tr -d '\r')
  H shell "simpleperf record --app $ID -e cpu-clock -f 4000 --duration 26 -o $D/$name.data" >/dev/null 2>&1 &
  local rec=$!
  sleep 1
  H shell "for k in \$(seq 1 20); do input tap $x $y; sleep 1.2; done"
  wait $rec || true
  H shell "simpleperf report -i $D/$name.data --sort tid,comm -n" 2>/dev/null | tr -d '\r' > "$OUT/$name-threads.txt"
  H shell "simpleperf report -i $D/$name.data --tids $pid --sort dso,symbol -n --percent-limit 0.05" 2>/dev/null | tr -d '\r' > "$OUT/$name-main.txt"
  H shell "rm -f $D/$name.data"
  echo "$name: main thread $(grep -m1 -E '^Event count' "$OUT/$name-main.txt" || true), pid $pid"
  H shell am force-stop "$ID"
}
for r in $(seq 1 "${ROUNDS:-2}"); do
  if [ $((r % 2)) = 1 ]; then arm store "$STORE" "$r"; arm patched "$PATCHED" "$r"
  else arm patched "$PATCHED" "$r"; arm store "$STORE" "$r"; fi
done
cleanup
trap - EXIT
echo "gone: package $(H shell pm list packages "$ID" | grep -c "$ID" || true), path $(H shell pm path "$ID" 2>/dev/null | grep -c . || true), data $(H shell ls -d "/data/data/$ID" 2>&1 | grep -c 'No such' || true)/1 absent, perf dir $(H shell ls /data/local/tmp | tr -d '\r' | grep -c vmbench-perf || true)"
owners > "$OUT/mention-after.txt"
if cmp -s "$OUT/mention-before.txt" "$OUT/mention-after.txt"; then echo "owner apps unchanged"; else echo "owner apps CHANGED" >&2; exit 1; fi
