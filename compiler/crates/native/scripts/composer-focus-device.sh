#!/usr/bin/env bash
# A field in a screen's bottom toolbar takes focus, raises the keyboard, takes typing and rides above it, on a
# real Android emulator or device (the unit tests cannot: it is the keyboard's frame that removed the toolbar).
#   ANDROID_SERIAL=emulator-5570 BLOOM=path/to/bloom GRADLE=path/to/gradle bash scripts/composer-focus-device.sh
# Needs the Android SDK (adb), JDK 17 and Gradle as `bloom build android` does. Not part of `cargo test`.
set -euo pipefail
: "${ANDROID_SERIAL:?name an emulator (adb devices); never a phone that is in use}"
BLOOM=${BLOOM:-bloom}
ADB=${ADB:-adb}
adb() { "$ADB" -s "$ANDROID_SERIAL" "$@"; }
DIR=$(mktemp -d); trap 'rm -rf "$DIR"' EXIT
cd "$DIR" && "$BLOOM" new Focus >/dev/null && cd Focus
rm -rf Tests Sources/FocusKit && python3 - <<'PY'
import re
s = open('Package.bloom').read()
s = re.sub(r'\s*\.tests\([^\n]*\),?\n', '\n', s).replace('.module("FocusKit"),', '').replace('dependencies: ["FocusKit"]', 'dependencies: []')
open('Package.bloom', 'w').write(s)
PY
cat > Sources/Focus/App.bloom <<'BLOOM'
public struct Row: Identifiable { public let id: String }

public struct App: View {
  @State private var draft = ""
  let rows = [Row(id: "a"), Row(id: "b")]
  func send(_ text: String) { draft = "" }
  public var body: some View {
    VirtualList(rows, { r in Text(r.item.id).padding(.md) })
      .title("Focus")
      .bottomToolbar { ChatComposer($draft, { onSend: send }) }
      .replacesBottomBar(false)
  }
}
BLOOM
"$BLOOM" build android --target native --generate >/dev/null
(cd .bloom/native/android && "${GRADLE:-gradle}" --offline :app:assembleDebug --console=plain -q)
adb install -r .bloom/native/android/app/build/outputs/apk/debug/app-debug.apk >/dev/null
adb shell input keyevent KEYCODE_HOME
adb shell am force-stop so.bloom.focus
adb shell am start -n so.bloom.focus/.MainActivity | tail -1
sleep 4
field() {
  adb shell uiautomator dump /sdcard/focus.xml >/dev/null
  adb pull /sdcard/focus.xml focus.xml >/dev/null
  python3 - <<'PY'
import re
x = open('focus.xml').read()
for m in re.finditer(r'<node ([^>]*)>', x):
    a = dict(re.findall(r'([a-z-]+)="([^"]*)"', m.group(1)))
    if 'EditText' in a.get('class', ''):
        top = int(re.findall(r'\d+', a['bounds'])[1])
        print(a['focused'], top, a['text'])
        break
PY
}
# A window that regains focus may bring the keyboard back by itself: start from a hidden one.
keyboard() { adb shell dumpsys input_method | grep -c "mInputShown=true" || true; }
if [ "$(keyboard)" -ge 1 ]; then adb shell input keyevent KEYCODE_BACK; sleep 1; fi
[ "$(keyboard)" -eq 0 ] || { echo "the keyboard would not hide"; exit 1; }
read -r _ before _ <<<"$(field)"
adb shell input tap 480 $((before + 60))
sleep 2
read -r focused after text <<<"$(field)"
shown=$(adb shell dumpsys input_method | grep -c "mInputShown=true" || true)
adb shell input text hello
sleep 1
read -r _ _ typed <<<"$(field)"
[ "$focused" = true ] || { echo "FAIL: the field did not take focus"; exit 1; }
[ "$shown" -ge 1 ] || { echo "FAIL: the keyboard did not rise"; exit 1; }
[ "$after" -lt "$before" ] || { echo "FAIL: the field did not rise with the keyboard ($before -> $after)"; exit 1; }
[ "$typed" = hello ] || { echo "FAIL: typing did not reach the field ('$typed')"; exit 1; }
echo "composer focus: focused, keyboard up, the field rose from $before to $after, typed '$typed'"
