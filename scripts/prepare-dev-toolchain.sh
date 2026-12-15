#!/usr/bin/env bash
# Prepare an app's published compiler before either shared dev server stops. Only the verified
# version goes to stdout. Any missing file, failed install or unusable CLI aborts the restart.
set -euo pipefail
cd "${1:?pass the toolchain directory}"
if [[ ! -f package.json || ! -f bun.lock ]]; then
  echo "Bloom needs both package.json and bun.lock in $PWD" >&2
  exit 1
fi
package=node_modules/@oxy.so/bloom-language-compiler
version="$(node -p 'require("./package.json").dependencies["@oxy.so/bloom-language-compiler"]')"
if [[ ! "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
  echo "Bloom needs an exact release version in $PWD/package.json" >&2
  exit 1
fi
bun install --frozen-lockfile --ignore-scripts >&2
if [[ "$(node -p 'require("./node_modules/@oxy.so/bloom-language-compiler/package.json").version')" != "$version" ||
      ! -s "$package/ui/Package.bloom" || ! -s "$package/ui/social/Package.bloom" ]]; then
  echo "Incomplete Bloom $version toolchain in $PWD" >&2
  exit 1
fi
actual="$(./node_modules/.bin/bloom --version)"
if [[ "$actual" != "bloom $version" ]]; then
  echo "Expected bloom $version from $PWD, got $actual" >&2
  exit 1
fi
printf '%s\n' "$version"
