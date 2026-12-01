#!/usr/bin/env bash
# A patch's cost at a cold start with the install held fixed (ADR 0004 D4): the gate's patched APK
# (scripts/vm-gate-android.sh), cold-launched in each load mode of tests/android/vm-gate/MainActivity.kt
# in turn, the order rotated every cycle. `none` binds no patch: the store build's code in the same
# install, so the install's own compile and placement cancel out (the gate's two APKs are installed
# once per arm, so that varies between its arms). Prints TotalTime, feed shown and the bind, per launch.
#   [MODES="none background after-first-frame"] [CYCLES=12] [DEADLINE=<epoch s>]
#     scripts/vm-gate-modes-device.sh <patched apk> <out dir>
# By the device lane's rules: the 8a leased first; only `so.oxy.bloom.vmbench`, absent before and
# verified gone after; `org.mention*` left as it was; each cycle starts below COOL tenths of a °C.
set -u
APK=$1 O=$2
ID=so.oxy.bloom.vmbench
H() { hangar adb pixel-8a "$@"; }
mkdir -p "$O"
{ for p in $(H shell pm list packages | tr -d '\r' | grep -E 'package:(org|earth)\.mention' | sed 's/^package://' | sort); do echo "$p $(H shell dumpsys package "$p" | tr -d '\r' | grep -E 'versionCode|lastUpdateTime' | tr -s ' ' | tr '\n' ' ')"; done; } > "$O/mention-before.txt"
if H shell pm list packages "$ID" | grep -q "$ID"; then echo "$ID is already installed: refusing" >&2; exit 1; fi
trap 'H uninstall "$ID" >/dev/null 2>&1 || true' EXIT
H install -r "$APK" | tail -1
H shell am start -n "$ID/.MainActivity" >/dev/null; sleep 10; H shell am force-stop "$ID"
H shell cmd package compile -m speed-profile -f "$ID" | tail -1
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
read -r -a modes <<< "${MODES:-none background after-first-frame}"
for i in $(seq 1 "${CYCLES:-12}"); do
  if [ -n "${DEADLINE:-}" ] && [ "$(date -u +%s)" -gt "$DEADLINE" ]; then echo "deadline: stopping before cycle $i"; break; fi
  while true; do
    t=$(H shell dumpsys battery | awk '/temperature/ {print $2}' | tr -d '\r')
    [ "${t:-999}" -lt "${COOL:-380}" ] && break
    echo "battery $t: waiting to cool"; sleep 30
  done
  n=${#modes[@]}
  for k in $(seq 0 $((n - 1))); do
    mode=${modes[$(( (k + i) % n ))]}
    manual "$O/manual.txt"
    H shell am force-stop "$ID"; sleep 3; H logcat -c
    tt=$(H shell am start -S -W -n "$ID/.MainActivity" --es load "$mode" | tr -d '\r' | grep TotalTime | grep -oE '[0-9]+')
    sleep 4
    log=$(H logcat -d -v epoch | tr -d '\r')
    s=$(echo "$log" | grep -E "START u0.*$ID" | head -1 | awk '{print $1}')
    at() { echo "$log" | grep -E "$1" | head -1 | awk -v a="$s" '{ if (a) printf "%d", ($1 - a) * 1000; else print "-" }'; }
    echo "cycle $i mode=$mode total=$tt shown=$(at 'BENCH feed-shown') bound=$(at 'BENCH patch bound') battery=$t" | tee -a "$O/modes.txt"
  done
done
H shell am force-stop "$ID"; H uninstall "$ID" | tail -1
trap - EXIT
echo "gone: package $(H shell pm list packages "$ID" | grep -c "$ID" || true), path $(H shell pm path "$ID" 2>/dev/null | grep -c . || true), data $(H shell ls -d "/data/data/$ID" 2>&1 | grep -c 'No such' || true)/1 absent"
{ for p in $(H shell pm list packages | tr -d '\r' | grep -E 'package:(org|earth)\.mention' | sed 's/^package://' | sort); do echo "$p $(H shell dumpsys package "$p" | tr -d '\r' | grep -E 'versionCode|lastUpdateTime' | tr -s ' ' | tr '\n' ' ')"; done; } > "$O/mention-after.txt"
if cmp -s "$O/mention-before.txt" "$O/mention-after.txt"; then echo "org.mention packages unchanged"; else echo "org.mention packages CHANGED" >&2; exit 1; fi
