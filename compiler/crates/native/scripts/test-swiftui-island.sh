#!/usr/bin/env bash
# Build a generated island against the installed iOS SDK and exercise its real controls in Simulator.
set -euo pipefail
native=$(cd "$(dirname "$0")/.." && pwd)
# The Cargo workspace is the repository root, three levels above compiler/crates/native.
workspace=$(cd "$native/../../.." && pwd)
work=$(mktemp -d "${TMPDIR:-/tmp}/bloom-swiftui-island.XXXXXXXX")
trap 'rm -rf "$work"' EXIT
module=IslandKeyedSuggestions
mkdir -p "$work/fixture/Sources/$module" "$work/fixture/Sources/NewSkill" "$work/fixture/Sources/ControlFace" "$work/fixture/Sources/SettingsChoiceCheck" "$work/check"
cp "$native/tests/golden-swift/island_keyed_suggestions.bloom" "$work/fixture/Sources/$module/Choices.bloom"
cp "$native/tests/golden-swift/settings_form.bloom" "$work/fixture/Sources/NewSkill/Form.bloom"
cp "$native/tests/apple-island/ControlFace.bloom" "$work/fixture/Sources/ControlFace/Control.bloom"
cp "$native/tests/golden-swift/settings_choice.bloom" "$work/fixture/Sources/SettingsChoiceCheck/Form.bloom"
cat > "$work/fixture/Package.bloom" <<MANIFEST
let package = Package(name: "IslandFixture", platforms: [.iOS(17)], targets: [.module("$module", native: .island), .module("NewSkill", native: .island), .module("ControlFace", native: .island), .module("SettingsChoiceCheck")])
MANIFEST
cp -R "$native/tests/apple-island/." "$work/check/"
cargo run --locked --manifest-path "$workspace/Cargo.toml" -p bloom_native --bin bloom-native -- \
  emit --target swiftui "$work/fixture" --module "$module,NewSkill,ControlFace,SettingsChoiceCheck" --swift-package "$work/check/Generated"
(
  cd "$work/check"
  xcodegen generate --quiet
  simulator=${BLOOM_IOS_SIMULATOR:-$(xcrun simctl list devices available -j | python3 -c '
import json, sys
runtimes = json.load(sys.stdin)["devices"]
for runtime, devices in reversed(list(runtimes.items())):
    if ".iOS-" in runtime:
        for device in devices:
            if device["name"].startswith("iPhone"):
                print(device["udid"])
                sys.exit(0)
sys.exit("An available iPhone simulator is required")')}
  result=${BLOOM_XCRESULT:-$work/IslandCheck.xcresult}
  xcrun simctl boot "$simulator" || xcrun simctl bootstatus "$simulator" -b
  xcrun simctl bootstatus "$simulator" -b
  if ! xcodebuild test -quiet -scheme IslandCheck -project IslandCheck.xcodeproj \
    -destination "platform=iOS Simulator,id=$simulator" -parallel-testing-enabled NO \
    -resultBundlePath "$result"; then
    if [[ -d "$result" ]]; then
      xcrun xcresulttool get test-results summary --path "$result" --compact
      xcrun xcresulttool get test-results tests --path "$result" --compact
    fi
    exit 1
  fi
  if [[ -n "${GITHUB_OUTPUT:-}" ]]; then
    printf 'simulator=%s\n' "$simulator" >> "$GITHUB_OUTPUT"
  fi
)
