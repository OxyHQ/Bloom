#!/usr/bin/env bash
# The Bloom VM's bench APK on a leased hangar device (ADR 0004 D4), by the device lane's rules:
# only `so.oxy.bloom.vmbench`, absent before and verified gone after (package, `pm path`, its data);
# `org.mention*` packages recorded before and after and left as they were; no setting changed;
# each arm started below COOL tenths of a °C (default 350, the lane's 35 °C; its start temperature
# recorded in temps.txt); each round a cold launch.
#   scripts/vm-bench-device.sh <device> <apk> <out dir> [logic rounds] [view rounds] [frames]
# The device must already be leased (`hangar lock <device>`).
set -euo pipefail
DEV=$1 APK=$2 OUT=$3 LOGIC=${4:-3} VIEW=${5:-3} FRAMES=${6:-300}
ID=so.oxy.bloom.vmbench
H() { hangar adb "$DEV" "$@"; }
mkdir -p "$OUT"
{ for p in $(H shell pm list packages | tr -d '\r' | grep -E 'package:(org|earth)\.mention' | sed 's/^package://' | sort); do echo "$p $(H shell dumpsys package "$p" | tr -d '\r' | grep -E 'versionCode|lastUpdateTime' | tr -s ' ' | tr '\n' ' ')"; done; } > "$OUT/mention-before.txt"
if H shell pm list packages "$ID" | grep -q "$ID"; then echo "$ID is already installed: refusing" >&2; exit 1; fi
cool() {
  while true; do
    t=$(H shell dumpsys battery | awk '/temperature/ {print $2}' | tr -d '\r')
    [ "${t:-999}" -lt "${COOL:-350}" ] && { echo "$ARM battery ${t}" >> "$OUT/temps.txt"; echo "$ARM: battery ${t} (tenths °C)"; return; }
    echo "battery ${t}: waiting to cool"; sleep 30
  done
}
run() { # <name> <extras…>: one cold launch, its log until `done` (or a failure)
  local name=$1; shift
  ARM=$name
  cool
  H logcat -c
  H shell am start -S -W -n "$ID/.MainActivity" "$@" > /dev/null
  for _ in $(seq 1 600); do
    if H logcat -d -s VMBench:I AndroidRuntime:E | grep -qE 'VMBench *: (done|failed)|FATAL'; then break; fi
    sleep 1
  done
  H logcat -d -s VMBench:I AndroidRuntime:E > "$OUT/$name.log"
  # Out of the foreground, so the device cools between arms.
  H shell am force-stop "$ID"
  grep -E 'VMBench' "$OUT/$name.log" | sed 's/.*VMBench *: //' | grep -vE '^  (micro|toggle|feed|decode).*' || true
}
trap 'H uninstall "$ID" >/dev/null 2>&1 || true' EXIT
H install "$APK" | tail -1
for r in $(seq 1 "$LOGIC"); do run "logic-$r" --es mode logic --ei rounds 1; grep -hE 'micro|toggle|feed|decode' "$OUT/logic-$r.log" | sed 's/.*VMBench *: //'; done
for r in $(seq 1 "$VIEW"); do run "view-$r" --es mode view --ei rounds 3 --ei frames "$FRAMES"; done
H uninstall "$ID" | tail -1
trap - EXIT
echo "gone: package $(H shell pm list packages "$ID" | grep -c "$ID" || true), path $(H shell pm path "$ID" 2>/dev/null | grep -c . || true), data $(H shell ls -d "/data/data/$ID" 2>&1 | grep -c 'No such' || true)/1 absent"
{ for p in $(H shell pm list packages | tr -d '\r' | grep -E 'package:(org|earth)\.mention' | sed 's/^package://' | sort); do echo "$p $(H shell dumpsys package "$p" | tr -d '\r' | grep -E 'versionCode|lastUpdateTime' | tr -s ' ' | tr '\n' ' ')"; done; } > "$OUT/mention-after.txt"
cmp -s "$OUT/mention-before.txt" "$OUT/mention-after.txt" && echo "org.mention packages unchanged: $(tr '\n' ' ' < "$OUT/mention-after.txt")"
