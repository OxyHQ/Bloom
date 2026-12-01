#!/usr/bin/env bash
# The Bloom VM's interpreter profiled on a leased hangar device (ADR 0004 D4): the bench APK
# (a PROFILEABLE=1 build of scripts/vm-bench-android.sh) in logic mode, compiled `speed`, sampled
# by simpleperf for that app only, into a folder of its own under /data/local/tmp that is deleted
# afterwards. By the device lane's rules: `so.oxy.bloom.vmbench` absent before and verified gone
# after, `org.mention*` recorded before and after, no setting changed.
#   scripts/vm-perf-device.sh <device> <apk> <out dir> [seconds]
# Writes <out>/symbols.txt (samples by symbol), <out>/dso.txt, and <out>/exec.txt (oatdump's code
# for Interp.exec, when the device has oatdump).
set -euo pipefail
DEV=$1 APK=$2 OUT=$3 SECS=${4:-8}
ID=so.oxy.bloom.vmbench
D=/data/local/tmp/vmbench-perf
H() { hangar adb "$DEV" "$@"; }
mkdir -p "$OUT"
{ for p in $(H shell pm list packages | tr -d '\r' | grep -E 'package:(org|earth)\.mention' | sed 's/^package://' | sort); do echo "$p $(H shell dumpsys package "$p" | tr -d '\r' | grep -E 'versionCode|lastUpdateTime' | tr -s ' ' | tr '\n' ' ')"; done; } > "$OUT/mention-before.txt"
if H shell pm list packages "$ID" | grep -q "$ID"; then echo "$ID is already installed: refusing" >&2; exit 1; fi
if H shell ls -d "$D" 2>/dev/null | grep -q vmbench-perf; then echo "$D exists: refusing" >&2; exit 1; fi
cleanup() {
  H shell rm -rf "$D" >/dev/null 2>&1 || true
  H uninstall "$ID" >/dev/null 2>&1 || true
}
trap cleanup EXIT
H install "$APK" | tail -1
H shell cmd package compile -m speed -f "$ID" | tail -1
H shell mkdir "$D"
H shell am start -S -n "$ID/.MainActivity" --es mode logic --ei rounds 30 >/dev/null
sleep 3
H shell simpleperf record --app "$ID" -e cpu-clock -f 4000 --duration "$SECS" -o "$D/perf.data" 2>&1 | tail -2
H shell simpleperf report -i "$D/perf.data" --sort symbol -n --percent-limit 0.3 2>/dev/null | tr -d '\r' > "$OUT/symbols.txt"
H shell simpleperf report -i "$D/perf.data" --sort dso -n 2>/dev/null | tr -d '\r' > "$OUT/dso.txt"
APKPATH=$(H shell pm path "$ID" | tr -d '\r' | sed 's/^package://')
ODEX="$(dirname "$APKPATH")/oat/arm64/base.odex"
if H shell 'command -v oatdump' >/dev/null 2>&1; then
  H shell "oatdump --oat-file=$ODEX --class-filter=so.oxy.bloom.vm.Interp --method-filter=exec" 2>/dev/null | tr -d '\r' > "$OUT/exec.txt" || true
fi
H shell am force-stop "$ID"
cleanup
trap - EXIT
echo "gone: package $(H shell pm list packages "$ID" | grep -c "$ID" || true), path $(H shell pm path "$ID" 2>/dev/null | grep -c . || true), perf dir $(H shell ls /data/local/tmp | tr -d '\r' | grep -c vmbench-perf || true)"
{ for p in $(H shell pm list packages | tr -d '\r' | grep -E 'package:(org|earth)\.mention' | sed 's/^package://' | sort); do echo "$p $(H shell dumpsys package "$p" | tr -d '\r' | grep -E 'versionCode|lastUpdateTime' | tr -s ' ' | tr '\n' ' ')"; done; } > "$OUT/mention-after.txt"
if cmp -s "$OUT/mention-before.txt" "$OUT/mention-after.txt"; then echo "org.mention packages unchanged"; else echo "org.mention packages CHANGED" >&2; exit 1; fi
head -40 "$OUT/symbols.txt"
