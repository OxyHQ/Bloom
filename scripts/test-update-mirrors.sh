#!/usr/bin/env bash
set -euo pipefail
while read -r var; do unset "$var"; done < <(env | sed -n 's/^\(GIT_[A-Z_]*\)=.*/\1/p')

src="$(cd "$(dirname "$0")" && pwd)/update-mirrors.sh"
tmp=$(mktemp -d "${TMPDIR:-/tmp}/test-update-mirrors.XXXXXX")
trap 'rm -rf "${tmp}"' EXIT
export HOME="${tmp}/home" GIT_AUTHOR_NAME=test GIT_AUTHOR_EMAIL=test@example.com GIT_COMMITTER_NAME=test GIT_COMMITTER_EMAIL=test@example.com
mkdir -p "${HOME}/Library/Logs"
root="${tmp}/OxyHQ"
mkdir -p "${root}" "${tmp}/bin"
export OXYHQ_ROOT="$root"
unset OXY_MIRRORS_HOME OXY_MIRRORS_COPY
failures=0
check() {
  if ! eval "$1"; then
    echo "FAIL: $2" >&2
    failures=$((failures + 1))
  fi
}

mirror() {
  local repo=$1 branch=$2
  git init -q --bare -b "${branch}" "${tmp}/origin/${repo}.git"
  git clone -q "${tmp}/origin/${repo}.git" "${tmp}/author-${repo}" 2>/dev/null
  (
    cd "${tmp}/author-${repo}"
    git checkout -q -b "${branch}" 2>/dev/null || true
    echo one >file.txt
    if [ "$repo" = Bloom ]; then
      mkdir -p scripts
      cp "$src" scripts/
    fi
    git add -- file.txt
    if [ "$repo" = Bloom ]; then git add -- scripts/update-mirrors.sh; fi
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
mirror Mention main
mirror Peable main
mirror Gemies main
advance Bloom two
advance Gemies two
advance Peable two
advance Mention two
run
for name in Bloom Mention Peable Gemies; do
  check "grep -Fxq two '$root/$name/file.txt'" "$name fast-forwards on main"
done
echo mine >>"$root/oxy/file.txt"
advance oxy three
git -C "$root/Gemies" switch -qc local-work
advance Gemies three
echo my-commit >>"$root/Mention/file.txt"
git -C "$root/Mention" commit -qam mine
advance Mention three
run
check 'grep -Fxq mine "$root/oxy/file.txt"' 'keeps local edits'
check 'grep -Fxq my-commit "$root/Mention/file.txt"' 'keeps local commits'
check '! grep -Fxq three "$root/Gemies/file.txt"' 'keeps a different branch'
for name in oxy Mention Gemies; do
  check "grep -Fq '$name:' '$root/MIRRORS-STUCK.txt'" "$name reported"
done
exit "$failures"
