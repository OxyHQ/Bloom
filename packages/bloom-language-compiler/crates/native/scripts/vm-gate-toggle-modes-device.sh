#!/usr/bin/env bash
# The toggle within one install (ADR 0004 D4): the gate's patched APK, runs of 20 taps on the
# Settings switch with `--es load none` (no patch: the store build's code in the same install) and
# `background` (the gate's), the order rotated per run; per run the taps' handler-to-commit and the
# UI thread's work (`BENCH frames`). bench/native/toggle.sh's protocol otherwise, by the device lane's
# rules (the 8a leased first; only `so.oxy.bloom.vmbench`, verified gone; `org.mention*` unchanged).
#   [RUNS=8] [DEADLINE=<epoch s>] [TX=${TX:-810} TY=${TY:-2295}] scripts/vm-gate-toggle-modes-device.sh <patched apk> <out dir>
set -u
APK=$1 O=$2; ID=so.oxy.bloom.vmbench; mkdir -p "$O"
H() { hangar adb pixel-8a "$@"; }
DEADLINE=${DEADLINE:-$(( $(date -u +%s) + 86400 ))}
{ for p in $(H shell pm list packages | tr -d '\r' | grep -E 'package:(org|earth)\.mention' | sed 's/^package://' | sort); do echo "$p $(H shell dumpsys package "$p" | tr -d '\r' | grep -E 'versionCode|lastUpdateTime' | tr -s ' ' | tr '\n' ' ')"; done; } > $O/mention-before.txt
H shell pm list packages $ID | grep -q $ID && { echo "$ID installed: refusing"; exit 1; }
UIXML=$(H shell 'test -e /sdcard/ui.xml && echo 1 || echo 0' | tr -d '\r')
trap 'H uninstall $ID >/dev/null 2>&1 || true' EXIT
H install -r "$APK" | tail -1
H shell am start -n $ID/.MainActivity >/dev/null; sleep 10; H shell am force-stop $ID
H shell cmd package compile -m speed-profile -f $ID | tail -1
TX=${TX:-810} TY=${TY:-2295}
modes=(none background)
for i in $(seq 1 ${RUNS:-8}); do
  for k in 0 1; do
    [ $(date -u +%s) -gt $DEADLINE ] && { echo "deadline: stopping at run $i"; break 2; }
    t=$(H shell dumpsys battery | awk '/temperature/ {print $2}' | tr -d '\r')
    while [ "${t:-999}" -ge 380 ]; do echo "battery $t: waiting"; sleep 30; t=$(H shell dumpsys battery | awk '/temperature/ {print $2}' | tr -d '\r'); done
    mode=${modes[$(( (k + i) % 2 ))]}
    H shell am force-stop $ID; sleep 2
    H shell am start -n $ID/.MainActivity --es load $mode >/dev/null; sleep 4
    H shell input tap $TX $TY; sleep 2
    H shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
    b=$(H shell cat /sdcard/ui.xml | tr -d '\r' | grep -oE 'checkable="true"[^>]*bounds="\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]"' | sed -n 2p | grep -oE '\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]' | grep -oE '[0-9]+' | tr '\n' ' ')
    set -- $b
    if [ $# -ne 4 ]; then echo "run $i $mode: no switch found" | tee -a $O/runs.txt; continue; fi
    x=$(( ($1 + $3) / 2 )); y=$(( ($2 + $4) / 2 ))
    H logcat -c
    H shell "for k in \$(seq 1 20); do input tap $x $y; sleep 1.2; done"
    sleep 1
    H logcat -d | tr -d '\r' > $O/log.tmp
    grep -oE 'BENCH toggle [0-9.]+' $O/log.tmp | awk '{print $3}' > $O/$mode-$i-toggle.txt
    grep -oE 'BENCH frames .*' $O/log.tmp > $O/$mode-$i-frames.txt || true
    rm -f $O/log.tmp
    ui=$(grep -oE 'ui=[0-9]+' $O/$mode-$i-frames.txt | cut -d= -f2 | awk '{s+=$1} END {print s+0}'); n=$(grep -oE ' n=[0-9]+' $O/$mode-$i-frames.txt | cut -d= -f2 | awk '{s+=$1} END {print s+0}')
    echo "run $i mode=$mode taps=$(wc -l < $O/$mode-$i-toggle.txt) ui=$ui frames=$n battery=$t" | tee -a $O/runs.txt
  done
done
H shell am force-stop $ID; H uninstall $ID | tail -1
trap - EXIT
[ "$UIXML" = 0 ] && H shell rm -f /sdcard/ui.xml
echo "gone: package $(H shell pm list packages $ID | grep -c $ID), path $(H shell pm path $ID 2>/dev/null | grep -c .), data $(H shell ls -d /data/data/$ID 2>&1 | grep -c 'No such')/1 absent"
{ for p in $(H shell pm list packages | tr -d '\r' | grep -E 'package:(org|earth)\.mention' | sed 's/^package://' | sort); do echo "$p $(H shell dumpsys package "$p" | tr -d '\r' | grep -E 'versionCode|lastUpdateTime' | tr -s ' ' | tr '\n' ' ')"; done; } > $O/mention-after.txt
cmp -s $O/mention-before.txt $O/mention-after.txt && echo "org.mention unchanged" || echo "org.mention CHANGED"
