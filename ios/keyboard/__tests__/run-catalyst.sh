#!/bin/bash
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
host="$here/.."
sdk=$(xcrun --sdk macosx --show-sdk-path)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
app="$work/KeyboardCheck.app/Contents"
mkdir -p "$app/MacOS"
cat > "$app/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>KeyboardCheck</string>
<key>CFBundleIdentifier</key><string>so.oxy.test.KeyboardCheck</string>
<key>CFBundleName</key><string>KeyboardCheck</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>1</string>
<key>UIApplicationSceneManifest</key><dict><key>UISceneConfigurations</key><dict>
<key>UIWindowSceneSessionRoleApplication</key><array><dict>
<key>UISceneDelegateClassName</key><string>InputProbe</string>
</dict></array></dict></dict>
</dict></plist>
PLIST
xcrun clang -target "$(uname -m)-apple-ios16.4-macabi" -isysroot "$sdk" -Wl,-F,"$sdk/System/iOSSupport/System/Library/Frameworks" \
  -iframework "$sdk/System/iOSSupport/System/Library/Frameworks" -L"$sdk/System/iOSSupport/usr/lib" -fobjc-arc -I"$host" -framework UIKit -framework Foundation \
  -framework CoreGraphics -framework UniformTypeIdentifiers -framework ImageIO \
  "$here/Probe.m" "$host/BloomKeyboardImageReceiver.m" -o "$app/MacOS/KeyboardCheck"
codesign -fs - "$work/KeyboardCheck.app"
"$app/MacOS/KeyboardCheck"
