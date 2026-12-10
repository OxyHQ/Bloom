#!/usr/bin/env bash
# Exercise the generated standalone iPhone app with its own runtime, resources and test window.
set -euo pipefail
simulator=${1:?pass the booted iPhone simulator UDID}
here=$(cd "$(dirname "$0")/.." && pwd)
# The Cargo workspace is the repository root, three levels above compiler/crates/native.
workspace=$(cd "$here/../../.." && pwd)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
fixture="$here/tests/connection-app"
cargo run --locked --quiet --manifest-path "$workspace/Cargo.toml" -p bloom_native -- emit \
  --target swiftui "$fixture" --out "$work/emitted" --ios-project "$work/app" --app-id so.bloom.connectioncheck
cd "$work/app"
cp -R "$fixture/Tests" .
cat > ConnectionTests.yml <<'YAML'
name: ConnectionCheck
include:
  - project.yml
targets:
  ConnectionTests:
    type: bundle.unit-test
    platform: iOS
    sources: [Tests]
    dependencies:
      - target: ConnectionCheck
      - package: BloomRuntime
        product: Bloom
      - package: BloomRuntime
        product: BloomUI
    settings:
      base:
        PRODUCT_BUNDLE_IDENTIFIER: so.bloom.connectioncheck.tests
        TEST_HOST: "$(BUILT_PRODUCTS_DIR)/ConnectionCheck.app/ConnectionCheck"
        BUNDLE_LOADER: "$(TEST_HOST)"
        GENERATE_INFOPLIST_FILE: YES
        SWIFT_VERSION: "6.0"
schemes:
  ConnectionTests:
    build:
      targets:
        ConnectionCheck: all
        ConnectionTests: [test]
    test:
      targets: [ConnectionTests]
YAML
xcodegen generate --spec ConnectionTests.yml --quiet
xcodebuild test -quiet -project ConnectionCheck.xcodeproj -scheme ConnectionTests \
  -destination "platform=iOS Simulator,id=$simulator" -parallel-testing-enabled NO \
  -resultBundlePath "${BLOOM_CONNECTION_XCRESULT:-$work/ConnectionTests.xcresult}"
