#!/usr/bin/env bash
# Build the Node addon and the bloomc CLI and put them where js/native.js and
# js/bloomc.js load them.
set -euo pipefail
cd "$(dirname "$0")/.."
# BLOOM_ADDON_PROFILE=dev builds the workspace's dev profile (opt-level 2) instead of release: CI's gate
# (validate.yml, Language packages) then shares its crates with `cargo test` rather than building them a
# second time with fat LTO. Every published addon is a release build (language-compiler-binaries.yml).
if [[ "${BLOOM_ADDON_PROFILE:-release}" == dev ]]; then
  cargo build --locked -p bloom_language_compiler_node -p bloomc "$@"
  release="${CARGO_TARGET_DIR:-../target}/debug"
else
  cargo build --release --locked -p bloom_language_compiler_node -p bloomc "$@"
  release="${CARGO_TARGET_DIR:-../target}/release"
fi
# Cargo emits the native library extension for this host.
case "$(uname -s)" in
  Darwin) addon=libbloom_language_compiler_node.dylib ;;
  *) addon=libbloom_language_compiler_node.so ;;
esac
cp "$release/$addon" bloom-language-compiler.node
cp "$release"/bloomc bloomc
