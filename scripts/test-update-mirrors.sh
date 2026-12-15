#!/usr/bin/env bash
# scripts/update-mirrors.sh: a clean mirror fast-forwards (and a Bloom move rebuilds the dev servers through
# rebuild-shared-binary.sh); a mirror with edits, local commits or on another branch is left exactly as it is and named in
# MIRRORS-STUCK.txt, which goes once every mirror is clean.
# Run: bash scripts/test-update-mirrors.sh
set -euo pipefail
while read -r var; do unset "$var"; done < <(env | sed -n 's/^\(GIT_[A-Z_]*\)=.*/\1/p')

src="$(cd "$(dirname "$0")" && pwd)/update-mirrors.sh"
tmp=$(mktemp -d "${TMPDIR:-/tmp}/test-update-mirrors.XXXXXX")
trap 'rm -rf "${tmp}"' EXIT
export HOME="${tmp}/home" GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.com GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.com
mkdir -p "${HOME}/Library/Logs"
root="${tmp}/OxyHQ"
mkdir -p "${root}" "${tmp}/bin"
export OXYHQ_ROOT="$root" BLOOM_DEV_LOG_DIR="$tmp/logs" BLOOM_SHARED_TARGET="$tmp/target" SHARED_BINARY_LOCK="$tmp/lock"
unset OXY_MIRRORS_HOME OXY_MIRRORS_COPY
# Exercise the real selection, lock and retry paths without starting a server or inspecting
# any processes/ports. The simulated listener reports success, never a PID.
export PATH="$tmp/bin:$PATH" FIXTURE="$tmp"
printf '#!/bin/sh\nexit 0\n' >"$tmp/bin/lsof"
printf '#!/bin/sh\n[ "$1" != -o ] || echo started\n' >"$tmp/bin/ps"
printf '#!/bin/sh\nexit 0\n' >"$tmp/bin/nohup"
cat >"$tmp/bin/cargo" <<'CARGO'
#!/usr/bin/env bash
echo rebuilt >>"$FIXTURE/rebuilt.txt"
mkdir -p "$CARGO_TARGET_DIR/debug"
[[ ! -e "$FIXTURE/build-fails" ]]
CARGO
chmod +x "$tmp/bin/"*

failures=0
check() {
  if ! eval "$1"; then
    echo "FAIL: $2" >&2
    failures=$((failures + 1))
  fi
}

# origin/<repo>.git and its mirror at <root>/<repo>, on <branch>. Bloom's carries both updater scripts.
mirror() {
  local repo=$1 branch=$2
  git init -q --bare -b "${branch}" "${tmp}/origin/${repo}.git"
  git clone -q "${tmp}/origin/${repo}.git" "${tmp}/author-${repo}" 2>/dev/null
  (
    cd "${tmp}/author-${repo}"
    git checkout -q -b "${branch}" 2>/dev/null || true
    echo one >file.txt
    if [ "${repo}" = Bloom ]; then
      mkdir -p scripts compiler/crates/lang
      touch compiler/crates/lang/build.rs
      cp "${src}" "$(dirname "$src")/rebuild-shared-binary.sh" scripts/
      cat >scripts/prepare-dev-toolchain.sh <<'PREPARE'
echo prepared >>"$FIXTURE/prepared.txt"
[[ -f "$1/package.json" && -f "$1/bun.lock" ]] || exit 1
[[ ! -e "$FIXTURE/install-fails" ]] || exit 1
echo 2.3.0
PREPARE
    elif [ "$repo" = Gemies ]; then
      mkdir -p packages/native
      touch packages/native/bloom.json
    elif [ "$repo" = Mention ]; then
      mkdir -p packages/frontend/toolchain
      touch packages/frontend/toolchain/{package.json,bun.lock}
    fi
    git add -A
    git commit -q -m one
    git push -q origin "${branch}"
  )
  git clone -q -b "${branch}" "${tmp}/origin/${repo}.git" "${root}/${repo}"
}
advance() {
  (cd "${tmp}/author-$1" && echo "$2" >>file.txt && git commit -q -am "$2" && git push -q origin HEAD)
}
run() { bash "${root}/Bloom/scripts/update-mirrors.sh" >>"${tmp}/out.txt" 2>&1; }

mirror Bloom main
mirror oxy main
mirror Gemies bloom
mirror Peable bloom
mirror Mention main
mention=Mention/.worktrees/bloom-migration-next-line
mv "$root/Mention" "$tmp/mention"
mkdir -p "$root/Mention/.worktrees"
mv "$tmp/mention" "$root/$mention"

# Clean mirrors fast-forward; Bloom moving rebuilds once.
advance Bloom two
advance oxy two
advance Gemies two
run
for repo in Bloom oxy Gemies; do
  check '[ "$(git -C "${root}/${repo}" rev-parse HEAD)" = "$(git -C "${tmp}/author-${repo}" rev-parse HEAD)" ]' "${repo} fast-forwards"
done
check '[ "$(wc -l <"${tmp}/rebuilt.txt" | tr -d " ")" = 1 ]' 'a move of Bloom or Gemies rebuilds once'
check '[ ! -e "${root}/MIRRORS-STUCK.txt" ]' 'clean mirrors leave no MIRRORS-STUCK.txt'

check '[ ! -e "$tmp/prepared.txt" ] && grep -q "compiler Bloom checkout" "$tmp/logs/dev4317.stamp"' 'Bloom and Gemies do not touch installed Mention'

# An installed app needs no Cargo, and is independent even if the source build fails in the same run.
pending="$root/.android-build/mirrors-rebuild-pending"
stamp="$tmp/logs/dev4350.stamp"
touch "$tmp/build-fails"
advance Mention two
run
check '[ "$(wc -l <"$tmp/rebuilt.txt")" -eq 1 ] && [ ! -e "$pending" ]' 'a packaged app needs no source build'
check 'grep -Fq "toolchain/node_modules/.bin/bloom dev web --port 4350 --release" "$stamp"' 'Mention keeps its own CLI and release services'
advance Bloom three
advance Mention three
run
check 'grep -Fxq "app $(git -C "$root/$mention" rev-parse HEAD)" "$stamp" && test -f "$pending"' 'a source failure does not block a package refresh'
rm "$tmp/build-fails"
touch -t 202301010000 "$pending"
run
check '[ ! -e "$pending" ] && [ "$(wc -l <"$tmp/prepared.txt")" -eq 2 ]' 'a source retry leaves the healthy app running'

# A failed toolchain install preserves the old listener. Only the affected app is retried.
touch "$tmp/install-fails"
advance Mention four
run
check 'grep -Fxq "$mention" "$pending" && ! grep -Fxq "app $(git -C "$root/$mention" rev-parse HEAD)" "$stamp"' 'install failed before touching the old server'
rm "$tmp/install-fails"
advance Gemies app-only
run
check '[ "$(wc -l <"$tmp/prepared.txt")" -eq 3 ] && [ -f "$pending" ]' 'a Gemies move does not retry or forget Mention'
touch -t 202301010000 "$pending"
run
check '[ ! -e "$pending" ] && [ "$(wc -l <"$tmp/rebuilt.txt")" -eq 4 ] && grep -Fxq "app $(git -C "$root/$mention" rev-parse HEAD)" "$stamp"' 'only Mention is retried'
run

# An edited mirror, one with a local commit and one on another branch are left alone and named.
echo mine >>"${root}/oxy/file.txt"
(cd "${root}/Gemies" && echo local >>file.txt && git commit -q -am local)
git -C "${root}/Peable" checkout -q -b elsewhere
advance oxy three
advance Gemies three
advance Peable two
oxy_before=$(git -C "${root}/oxy" rev-parse HEAD)
gemies_before=$(git -C "${root}/Gemies" rev-parse HEAD)
run
check '[ "$(git -C "${root}/oxy" rev-parse HEAD)" = "${oxy_before}" ] && grep -q mine "${root}/oxy/file.txt"' 'an edited mirror is not touched'
check '[ "$(git -C "${root}/Gemies" rev-parse HEAD)" = "${gemies_before}" ]' 'a mirror with a local commit is not touched'
check '[ "$(git -C "${root}/Peable" symbolic-ref --short HEAD)" = elsewhere ]' 'a mirror on another branch is not touched'
check 'grep -q "^oxy: tracked files are edited" "${root}/MIRRORS-STUCK.txt"' 'the edited mirror is named'
check 'grep -q "^Gemies: HEAD .* has commits origin/bloom does not" "${root}/MIRRORS-STUCK.txt"' 'the mirror with a local commit is named'
check 'grep -q "^Peable: on branch elsewhere" "${root}/MIRRORS-STUCK.txt"' 'the mirror on another branch is named'
check '[ "$(git -C "${root}/oxy" stash list | wc -l | tr -d " ")" = 0 ]' 'nothing is stashed'

# Once each is clean again, they move and the marker goes.
git -C "${root}/oxy" checkout -q -- file.txt
git -C "${root}/Gemies" reset -q --hard origin/bloom
git -C "${root}/Peable" checkout -q bloom
run
check '[ ! -e "${root}/MIRRORS-STUCK.txt" ]' 'MIRRORS-STUCK.txt goes once every mirror is clean'
check '[ "$(git -C "${root}/Peable" rev-parse HEAD)" = "$(git -C "${tmp}/author-Peable" rev-parse HEAD)" ]' 'a mirror back on its branch fast-forwards'

# A build in the Bloom mirror goes: agents build in their worktree's own target/.
mkdir -p "${root}/Bloom/target/debug" && echo branch-build >"${root}/Bloom/target/debug/bloom"
run
check '[ ! -e "${root}/Bloom/target" ]' "the Bloom mirror's target/ goes"

# The same lock covers package restarts, and --no-restart keeps the source downgrade check.
mkdir "$tmp/lock"
echo $$ >"$tmp/lock/pid"
echo started >"$tmp/lock/started"
if BLOOM_MOVED="$mention" SHARED_BINARY_LOCK_WAIT=0 bash "$root/Bloom/scripts/rebuild-shared-binary.sh" >>"$tmp/out.txt" 2>&1; then
  check false 'the package-only path respects the lock'
fi
rm -rf "$tmp/lock"
rm -r "$root/$mention/packages/frontend/toolchain"
if bash "$root/Bloom/scripts/rebuild-shared-binary.sh" >>"$tmp/out.txt" 2>&1; then
  check false 'a missing toolchain never falls back to the source compiler'
fi
check 'grep -Fq "compiler @oxy.so/bloom-language-compiler@2.3.0" "$stamp"' 'the installed app keeps its previous stamp'
echo 'commit unknown-commit' >"$tmp/target/debug/bloom.stamp"
if bash "$root/Bloom/scripts/rebuild-shared-binary.sh" --no-restart >>"$tmp/out.txt" 2>&1; then
  check false 'a source build refuses an unknown newer stamp'
fi
check 'grep -q "rebuilding would downgrade" "$tmp/out.txt"' 'the downgrade check ran'

check '! grep -q "^awk:" "$tmp/out.txt"' 'the platform-specific CLI matcher is valid in system awk'

# The LaunchAgent lets the dev servers outlive a run: launchd kills a finished job's process group unless it abandons it.
check 'grep -q "<key>AbandonProcessGroup</key><true/>" "$(dirname "${src}")/install-mirror-updater.sh"' 'the LaunchAgent abandons its process group (the dev servers it restarts outlive the run)'
check '! grep -q "<key>Nice</key>" "$(dirname "${src}")/install-mirror-updater.sh"' 'the LaunchAgent does not renice the dev servers it starts'

if [ "${failures}" -gt 0 ]; then
  cat "${tmp}/out.txt" >&2
  exit 1
fi
echo "update-mirrors: clean mirrors fast-forward, edited ones are left alone and named."
