#!/usr/bin/env bash
# Builds a Bloom app for the iOS simulator, installs it, launches it and takes a screenshot once it has drawn: the smoke
# test .github/workflows/ios-apps.yml runs for each app (and anyone can run on a Mac with Xcode and a booted simulator).
#
#   scripts/ios-smoke.sh <app dir> <screenshot.png> [simulator UDID, default: booted]
#
# The app must still be running a few seconds after its launch (a crash at startup fails the smoke). `BLOOM` names the
# compiler (default: `bloom` on PATH). With `BLOOM_IOS_REPORT=1`, an app whose sources do not emit for SwiftUI yet is
# reported (the count of diagnostics, the first of them) instead of failing.
set -euo pipefail

app_dir=$1
shot=$2
device=${3:-booted}
bloom=${BLOOM:-bloom}
settle=${BLOOM_IOS_SETTLE:-8}

say() { printf 'ios-smoke: %s\n' "$*" >&2; }

# Paths given relative to where the script was started, before it moves into the app.
[[ $shot == /* ]] || shot="$PWD/$shot"
[[ $bloom != */* || $bloom == /* ]] || bloom="$PWD/$bloom"
cd "$app_dir"
log=$(mktemp)
if ! "$bloom" build ios --generate >"$log" 2>&1; then
  count=$(grep -c 'swiftui: ' "$log" || true)
  say "$(basename "$app_dir"): $count SwiftUI diagnostics before the Swift is written"
  grep 'swiftui: ' "$log" | sed -E 's/^.*swiftui: //' | sort | uniq -c | sort -rn | head -20 >&2 || true
  rm -f "$log"
  if [[ ${BLOOM_IOS_REPORT:-0} == 1 ]]; then exit 0; fi
  exit 1
fi
if ! "$bloom" build ios >"$log" 2>&1; then
  say "$(basename "$app_dir"): the Swift does not compile"
  grep -E '^/.*: error:' "$log" | sed -E 's#^.*/\.bloom/native/ios/##' | sort -u | head -40 >&2 || tail -40 "$log" >&2
  rm -f "$log"
  if [[ ${BLOOM_IOS_REPORT:-0} == 1 ]]; then exit 0; fi
  exit 1
fi
rm -f "$log"

name=$(basename .bloom/dist/ios/simulator/*.app .app)
app=".bloom/dist/ios/simulator/$name.app"
bundle_id=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$app/Info.plist")
xcrun simctl install "$device" "$app"
xcrun simctl terminate "$device" "$bundle_id" >/dev/null 2>&1 || true
xcrun simctl launch "$device" "$bundle_id"
sleep "$settle"
# Still running: its process is listed under the simulator's launchd as UIKitApplication:<id>.
# (Read whole first: `grep -q` stops reading, and the SIGPIPE fails the pipe under pipefail.)
running=$(xcrun simctl spawn "$device" launchctl list)
if ! grep -q "UIKitApplication:$bundle_id\[" <<<"$running"; then
  say "$name exited within ${settle}s of its launch"
  exit 1
fi
mkdir -p "$(dirname "$shot")"
xcrun simctl io "$device" screenshot "$shot" >/dev/null
say "$name is running; screenshot in $shot"
