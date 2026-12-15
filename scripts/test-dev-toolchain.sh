#!/usr/bin/env bash
# Offline fixture. No mirrors, network, processes or ports are touched.
set -euo pipefail
prepare="$(cd "$(dirname "$0")" && pwd)/prepare-dev-toolchain.sh"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
cd "$tmp"
export PATH="$tmp/bin:$PATH"
package=node_modules/@oxy.so/bloom-language-compiler
mkdir -p "$package/ui/social" bin node_modules/.bin
cat >bin/bun <<'BUN'
#!/usr/bin/env bash
[[ "$*" == 'install --frozen-lockfile --ignore-scripts' && ! -e install-failed ]]
BUN
cat >node_modules/.bin/bloom <<'CLI'
#!/usr/bin/env bash
[[ "$*" == '--version' && ! -e cli-failed ]] || exit 1
cat cli-version
CLI
chmod +x bin/bun node_modules/.bin/bloom
expect_failure() {
  if bash "$prepare" "$tmp" >/dev/null 2>&1; then echo "unexpected success: $1" >&2; exit 1; fi
}
echo '{"dependencies":{"@oxy.so/bloom-language-compiler":"2.3.0"}}' >package.json
echo '{"version":"2.3.0"}' >"$package/package.json"
echo 'bloom 2.3.0' >cli-version
echo 'BloomUI' >"$package/ui/Package.bloom"
echo 'BloomSocial' >"$package/ui/social/Package.bloom"
expect_failure 'absent lockfile'
touch bun.lock
version="$(bash "$prepare" "$tmp")"
[[ "$version" == '2.3.0' ]] || { echo "unexpected version: $version" >&2; exit 1; }
touch install-failed
expect_failure 'failed install'
rm install-failed
touch cli-failed
expect_failure 'broken CLI'
rm cli-failed
echo 'bloom 2.2.0' >cli-version
expect_failure 'stale platform binary'
echo 'bloom 2.3.0' >cli-version
echo '{"version":"2.2.0"}' >"$package/package.json"
expect_failure 'stale SDK'
echo '{"version":"2.3.0"}' >"$package/package.json"
rm "$package/ui/social/Package.bloom"
expect_failure 'incomplete UI'
echo 'dev toolchain: ok'
