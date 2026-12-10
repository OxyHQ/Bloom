#!/usr/bin/env bash
# Frame times of the chrome on a REAL phone (the emulator renders in software, so its frames mean nothing): the same scroll and keyboard
# session as `perf-chrome-device.mjs`, driven by `adb shell input`, for a `base` apk and a `perf` apk of the same app, on the same device,
# alternating (base, perf, base, perf...) so that drift falls on both. Reports `dumpsys gfxinfo` per phase: frames, janky frames, and the
# 50th/90th/95th/99th percentile of the frame time, as the median of the runs, and (if the build has `RecomposeProbe`) the recompositions.
#
# It touches only the package it is told about (`--pkg`): read README.md before the first run, and never point it at the owner's own app.
#
#   PIXEL_OK=yes ANDROID_SERIAL=55151FDCH001L5 ./perf-pixel.sh --base base.apk --perf perf.apk --pkg so.bloom.perfchrome [--runs 5] [--routes scroll,list]
#
# The script refuses to run without `PIXEL_OK=yes`: a phone is somebody's, and this one types text, taps and swipes on it for a few minutes.
set -euo pipefail

ADB=${ADB:-adb}
RUNS=5
ROUTES=scroll,list
PKG=
BASE=
PERF=
while [ $# -gt 0 ]; do
  case $1 in
    --base) BASE=$2; shift 2 ;;
    --perf) PERF=$2; shift 2 ;;
    --pkg) PKG=$2; shift 2 ;;
    --runs) RUNS=$2; shift 2 ;;
    --routes) ROUTES=$2; shift 2 ;;
    -h|--help) sed -n '2,13p' "$0"; exit 0 ;;
    *) echo "unknown argument $1" >&2; exit 2 ;;
  esac
done
[ "${PIXEL_OK:-}" = yes ] || { echo "refusing: set PIXEL_OK=yes (this drives a real phone: ask its owner first)" >&2; exit 3; }
[ -n "${ANDROID_SERIAL:-}" ] || { echo "name the device in ANDROID_SERIAL" >&2; exit 2; }
[ -n "$BASE" ] && [ -n "$PERF" ] && [ -n "$PKG" ] || { echo "need --base, --perf and --pkg" >&2; exit 2; }
case $PKG in
  ai.gemies.app|ai.gemies.app.dev|onl.alia.app) echo "refusing: $PKG is a shipping app (install the test build under its own applicationId)" >&2; exit 3 ;;
esac
a() { "$ADB" -s "$ANDROID_SERIAL" "$@"; }
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT

read -r W H < <(a shell wm size | tail -1 | sed -E 's/.*: ([0-9]+)x([0-9]+).*/\1 \2/')
echo "device $ANDROID_SERIAL: ${W}x${H}, $(a shell getprop ro.product.model | tr -d '\r'), refresh $(a shell dumpsys display | grep -o 'renderFrameRate=[0-9.]*' | head -1)"

frames() { # prints: frames janky p50 p90 p95 p99
  local t; t=$(a shell dumpsys gfxinfo "$PKG")
  printf '%s %s %s %s %s %s\n' \
    "$(grep -m1 'Total frames rendered' <<<"$t" | sed -E 's/.*: ([0-9]+).*/\1/')" \
    "$(grep -m1 'Janky frames' <<<"$t" | sed -E 's/.*: ([0-9]+) .*/\1/')" \
    "$(grep -m1 '50th percentile' <<<"$t" | sed -E 's/.*: ([0-9]+)ms.*/\1/')" \
    "$(grep -m1 '90th percentile' <<<"$t" | sed -E 's/.*: ([0-9]+)ms.*/\1/')" \
    "$(grep -m1 '95th percentile' <<<"$t" | sed -E 's/.*: ([0-9]+)ms.*/\1/')" \
    "$(grep -m1 '99th percentile' <<<"$t" | sed -E 's/.*: ([0-9]+)ms.*/\1/')"
}
recomposed() { a logcat -d -s BloomRecompose:V 2>/dev/null | grep -o 'BloomRecompose: [A-Za-z]*' | sort | uniq -c | awk '{printf "%s=%s ", $3, $1}' || true; }
reset() { a shell dumpsys gfxinfo "$PKG" reset >/dev/null; a logcat -c || true; }

field_center() { # the centre of the first EditText, "x y"
  a shell uiautomator dump /sdcard/perf-pixel.xml >/dev/null
  a shell cat /sdcard/perf-pixel.xml | tr '>' '\n' | grep 'EditText' | head -1 | sed -E 's/.*bounds="\[([0-9]+),([0-9]+)\]\[([0-9]+),([0-9]+)\]".*/\1 \2 \3 \4/' | awk '{printf "%d %d\n", ($1+$3)/2, ($2+$4)/2}'
}

session() { # session <label> <route> <run> <apk>
  local label=$1 route=$2 run=$3 apk=$4
  a install -r "$apk" >/dev/null
  a shell setprop log.tag.BloomRecompose VERBOSE || true
  a shell am force-stop "$PKG"
  a shell am start -W -a android.intent.action.VIEW -d "parity://$route" "$PKG" >/dev/null
  sleep 4
  local x=$((W / 2)) hi=$((H * 28 / 100)) lo=$((H * 72 / 100))
  reset
  for i in 1 2 3 4 5 6; do
    if [ $((i % 2)) -eq 1 ]; then a shell input swipe $x $lo $x $hi 280; else a shell input swipe $x $hi $x $lo 280; fi
    sleep 0.35
  done
  sleep 0.6
  echo "$label $route $run scroll $(frames) | $(recomposed)" >>"$out/rows"
  read -r fx fy < <(field_center)
  reset
  # A first tap may not focus the field (the page is still settling): tap again until the keyboard is up.
  for _ in 1 2 3 4; do
    a shell input tap "$fx" "$fy"
    sleep 1.5
    a shell dumpsys input_method | grep -q 'mInputShown=true' && break
  done
  for i in 1 2 3 4 5; do
    a shell input text 'a%sline%sof%stext%sthat%sfills%sthe%scomposer%sfield%sacross%sseveral%slines%s'
    sleep 0.3
  done
  sleep 0.6
  echo "$label $route $run keyboard $(frames) | $(recomposed)" >>"$out/rows"
  reset
  a shell input keyevent 4
  sleep 1.5
  echo "$label $route $run dismiss $(frames) | $(recomposed)" >>"$out/rows"
  a shell am force-stop "$PKG"
}

a shell input keyevent KEYCODE_WAKEUP
for run in $(seq 1 "$RUNS"); do
  for route in ${ROUTES//,/ }; do
    session base "$route" "$run" "$BASE"
    session perf "$route" "$run" "$PERF"
    echo "run $run/$RUNS on $route done"
  done
done

echo
echo "median of $RUNS runs (frames janky p50 p90 p95 p99 in ms; then the recompositions of the last run)"
for route in ${ROUTES//,/ }; do
  for label in base perf; do
    for phase in scroll keyboard dismiss; do
      grep "^$label $route [0-9]* $phase " "$out/rows" | sed -E 's/ \|.*//' | awk -v l="$label" -v r="$route" -v p="$phase" '
        { for (i = 5; i <= 10; i++) v[i, NR] = $i; n = NR }
        END {
          printf "%-5s %-7s %-9s", l, r, p
          for (i = 5; i <= 10; i++) {
            m = 0; for (k = 1; k <= n; k++) a[k] = v[i, k] + 0
            for (x = 1; x <= n; x++) for (y = x + 1; y <= n; y++) if (a[y] < a[x]) { t = a[x]; a[x] = a[y]; a[y] = t }
            printf " %6s", a[int((n + 1) / 2)]
          }
          printf "\n"
        }'
      echo -n "                            recomposed: "; grep "^$label $route $RUNS $phase " "$out/rows" | sed -E 's/.*\| //'
    done
  done
done
cp "$out/rows" "${PERF_PIXEL_ROWS:-/tmp/perf-pixel-rows.txt}"
echo "raw rows: ${PERF_PIXEL_ROWS:-/tmp/perf-pixel-rows.txt}"
