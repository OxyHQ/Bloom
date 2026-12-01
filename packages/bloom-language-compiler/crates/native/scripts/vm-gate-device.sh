#!/usr/bin/env bash
# The patch gate on the Pixel 8a (ADR 0004 D4): the store APK and the patched APK
# (scripts/vm-gate-android.sh) through the store build's own gates, bench/native/bench.sh (cold
# start, idle PSS, 30 flings with gfxinfo, PSS after the feed) and toggle.sh (20 taps on a switch),
# in alternating rounds, by the device lane's rules:
# - only `so.oxy.bloom.vmbench`: absent before, verified gone after (package, `pm path`, its data);
# - the owner's apps (`org.mention*`, `earth.mention*`), each with its version and update time, recorded
#   before and after and left as they were: never uninstalled or overwritten (the owner's own Mention is
#   `org.mention.app.dev` from 2026-12-01); no setting changed;
# - each arm starts below COOL tenths of a °C (default 360, agreed with the device lane), recorded
#   in temps.txt; toggle.sh's /sdcard/ui.xml removed afterwards unless it was there before.
#   [DEADLINE=<epoch s>] scripts/vm-gate-device.sh <store apk> <patched apk> <out dir> [rounds] [bench runs] [toggle runs]
# Every row's interval: python3 scripts/vm-gate-stats.py <out dir>.
# The 8a must already be leased (`hangar lock pixel-8a`). Results land in <out dir>/run/<arm>-r<n>/,
# and the medians and p95 per arm, over every round, in <out dir>/gate.txt.
set -euo pipefail
STORE=$1 PATCHED=$2 OUT=$3 ROUNDS=${4:-3} RUNS=${5:-2} TOGGLES=${6:-2}
HERE=$(cd "$(dirname "$0")/.." && pwd)
B=$(cd "$HERE/../../bench/native" && pwd)
ID=so.oxy.bloom.vmbench
H() { hangar adb pixel-8a "$@"; }
mkdir -p "$OUT"
export BENCH_DIR=$OUT
{ for p in $(H shell pm list packages | tr -d '\r' | grep -E 'package:(org|earth)\.mention' | sed 's/^package://' | sort); do echo "$p $(H shell dumpsys package "$p" | tr -d '\r' | grep -E 'versionCode|lastUpdateTime' | tr -s ' ' | tr '\n' ' ')"; done; } > "$OUT/mention-before.txt"
if H shell pm list packages "$ID" | grep -q "$ID"; then echo "$ID is already installed: refusing" >&2; exit 1; fi
uixml() { H shell 'test -e /sdcard/ui.xml && echo 1 || echo 0' | tr -d '\r'; }
UIXML=$(uixml)
cleanup() {
  H uninstall "$ID" >/dev/null 2>&1 || true
  [ "$UIXML" = 0 ] && H shell rm -f /sdcard/ui.xml >/dev/null 2>&1 || true
}
trap cleanup EXIT
cool() {
  while true; do
    t=$(H shell dumpsys battery | awk '/temperature/ {print $2}' | tr -d '\r')
    [ "${t:-999}" -lt "${COOL:-360}" ] && { echo "$1 battery ${t}" >> "$OUT/temps.txt"; echo "$1: battery ${t} (tenths °C)"; return; }
    echo "battery ${t}: waiting to cool"; sleep 30
  done
}
# The Settings tab's centre, read once from the store APK's screen.
tab() {
  H install -r "$STORE" | tail -1 >&2
  H shell am start -S -W -n "$ID/.MainActivity" >/dev/null; sleep 5
  H shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
  H shell cat /sdcard/ui.xml | tr -d '\r' | grep -oE 'text="Settings"[^>]*bounds="\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]"' | head -1 |
    grep -oE '\[[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+\]' | grep -oE '[0-9]+' | tr '\n' ' ' |
    awk '{ printf "%d %d", ($1 + $3) / 2, ($2 + $4) / 2 }'
  H shell am force-stop "$ID"
}
read -r TX TY <<< "$(tab)"
[ -n "${TY:-}" ] || { echo "no Settings tab found" >&2; exit 1; }
echo "Settings tab at ($TX, $TY)"
arm() { # <arm> <apk> <round>
  cool "$1-r$3"
  bash "$B/bench.sh" "$1-r$3" "$2" "$ID" "$RUNS"
  H logcat -d -s BENCH:I | grep -oE 'BENCH patch .*' | tail -1 | tee "$OUT/run/$1-r$3/patch.txt" || true
  bash "$B/toggle.sh" "$1-r$3" "$ID" "$TOGGLES" "$TX" "$TY"
}
for r in $(seq 1 "$ROUNDS"); do
  # DEADLINE (epoch seconds): no round starts that would end after it (ARM_SECS per arm, default 480).
  if [ -n "${DEADLINE:-}" ] && [ $(( $(date -u +%s) + ${ARM_SECS:-480} * 2 )) -gt "$DEADLINE" ]; then echo "deadline: stopping before round $r"; break; fi
  # Alternate which arm goes first, so neither always runs on the cooler device.
  if [ $((r % 2)) = 1 ]; then arm store "$STORE" "$r"; arm patched "$PATCHED" "$r"
  else arm patched "$PATCHED" "$r"; arm store "$STORE" "$r"; fi
done
python3 - "$OUT" <<'EOF' | tee "$OUT/gate.txt"
import math, pathlib, re, statistics, sys
out = pathlib.Path(sys.argv[1])
def p95(xs):
    xs = sorted(xs); return xs[max(0, math.ceil(0.95 * len(xs)) - 1)]
for arm in ('store', 'patched'):
    rows, taps, frames = [], [], []
    for d in sorted((out / 'run').glob(f'{arm}-r*')):
        rows += [dict(re.findall(r'(\w+)=([0-9.]+)', l)) for l in (d / 'summary.txt').read_text().splitlines() if ' run ' in l]
        for f in sorted(d.glob('*-toggle.txt')):
            taps += [float(x) for x in f.read_text().split()]
            fr = f.with_name(f.name.replace('-toggle.txt', '-frames.txt'))
            if fr.exists():
                ls = [dict(re.findall(r'(\w+)=([0-9]+)', l)) for l in fr.read_text().splitlines()]
                frames.append((sum(int(l['ui']) for l in ls), sum(int(l['n']) for l in ls), len(f.read_text().split())))
    cols = []
    for k in ['total', 'shown', 'idlepss', 'frames', 'janky', 'p50', 'p90', 'p95', 'p99', 'pss', 'crash']:
        xs = [float(r[k]) for r in rows if k in r]
        if xs: cols.append(f"{k}={statistics.median(xs):g}/{p95(xs):g}")
    print(arm, f"runs={len(rows)}", ' '.join(cols))
    if taps: print(arm, f"toggle n={len(taps)} median={statistics.median(taps):.2f} p95={p95(taps):.2f} max={max(taps):.2f}")
    # The UI thread's work over each run's taps (FrameMetrics), per tap and per frame.
    if frames:
        per_tap = [u / t / 1000 for u, _, t in frames if t]
        per_frame = [u / n for u, n, _ in frames if n]
        print(arm, f"toggle UI work per tap median={statistics.median(per_tap):.2f} ms [{min(per_tap):.2f}-{max(per_tap):.2f}], per frame median={statistics.median(per_frame):.0f} us, runs={len(frames)}")
EOF
H uninstall "$ID" | tail -1
[ "$UIXML" = 0 ] && H shell rm -f /sdcard/ui.xml
trap - EXIT
echo "gone: package $(H shell pm list packages "$ID" | grep -c "$ID" || true), path $(H shell pm path "$ID" 2>/dev/null | grep -c . || true), data $(H shell ls -d "/data/data/$ID" 2>&1 | grep -c 'No such' || true)/1 absent, ui.xml $(uixml) (was $UIXML)"
{ for p in $(H shell pm list packages | tr -d '\r' | grep -E 'package:(org|earth)\.mention' | sed 's/^package://' | sort); do echo "$p $(H shell dumpsys package "$p" | tr -d '\r' | grep -E 'versionCode|lastUpdateTime' | tr -s ' ' | tr '\n' ' ')"; done; } > "$OUT/mention-after.txt"
if cmp -s "$OUT/mention-before.txt" "$OUT/mention-after.txt"; then echo "org.mention packages unchanged: $(tr '\n' ' ' < "$OUT/mention-after.txt")"; else echo "org.mention packages CHANGED" >&2; exit 1; fi
