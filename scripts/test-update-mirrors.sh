#!/usr/bin/env bash
# scripts/update-mirrors.sh: a clean mirror fast-forwards (and a Bloom move rebuilds the dev servers through
# rebuild-shared-binary.sh); a mirror with edits, local commits or on another branch is left exactly as it is and named in
# MIRRORS-STUCK.txt, which goes once every mirror is clean.
# Run: bash scripts/test-update-mirrors.sh
set -euo pipefail

src="$(cd "$(dirname "$0")" && pwd)/update-mirrors.sh"
tmp=$(mktemp -d "${TMPDIR:-/tmp}/test-update-mirrors.XXXXXX")
trap 'rm -rf "${tmp}"' EXIT
export HOME="${tmp}/home" GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.com GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.com
mkdir -p "${HOME}/Library/Logs"
root="${tmp}/OxyHQ"
mkdir -p "${root}"
failures=0
check() {
  if ! eval "$1"; then
    echo "FAIL: $2" >&2
    failures=$((failures + 1))
  fi
}

# origin/<repo>.git and its mirror at <root>/<repo>, on <branch>. Bloom's carries the updater and a stub rebuild script.
mirror() {
  local repo=$1 branch=$2
  git init -q --bare -b "${branch}" "${tmp}/origin/${repo}.git"
  git clone -q "${tmp}/origin/${repo}.git" "${tmp}/author-${repo}" 2>/dev/null
  (
    cd "${tmp}/author-${repo}"
    git checkout -q -b "${branch}" 2>/dev/null || true
    echo one >file.txt
    if [ "${repo}" = Bloom ]; then
      mkdir -p scripts
      cp "${src}" scripts/update-mirrors.sh
      printf '#!/usr/bin/env bash\necho rebuilt >>"%s/rebuilt.txt"\n' "${tmp}" >scripts/rebuild-shared-binary.sh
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

# The LaunchAgent lets the dev servers outlive a run: launchd kills a finished job's process group unless it abandons it.
check 'grep -q "<key>AbandonProcessGroup</key><true/>" "$(dirname "${src}")/install-mirror-updater.sh"' 'the LaunchAgent abandons its process group (the dev servers it restarts outlive the run)'
check '! grep -q "<key>Nice</key>" "$(dirname "${src}")/install-mirror-updater.sh"' 'the LaunchAgent does not renice the dev servers it starts'

if [ "${failures}" -gt 0 ]; then
  cat "${tmp}/out.txt" >&2
  exit 1
fi
echo "update-mirrors: clean mirrors fast-forward, edited ones are left alone and named."
