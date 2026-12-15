#!/usr/bin/env bash
# Keeps the owner's shared checkouts read-only mirrors of origin: the ONE thing that moves them. A user LaunchAgent runs it about
# every 60 s at low priority (scripts/install-mirror-updater.sh installs it; one line, see there). Nobody edits a mirror: every
# change is made in a worktree and lands through its repository's merge queue, and this brings the mirror up to it.
#
# For each mirror (<root>/<path> and the remote branch it follows), it fetches and fast-forwards. It never stashes, resets or
# merges anyone's work: a mirror with tracked changes, on another branch, or that cannot fast-forward is left exactly as it is,
# logged, and named in <root>/MIRRORS-STUCK.txt (removed once every mirror is clean again) so someone notices.
#
# Only scripts/rebuild-shared-binary.sh restarts dev servers. Pass it the moved mirrors so a change
# to Bloom refreshes source apps, while each app with a locked toolchain follows only its own mirror.
#
#   scripts/update-mirrors.sh            fetch, fast-forward, rebuild when needed
#   scripts/update-mirrors.sh --dry-run  say what it would do, change nothing
#
# Log: ~/Library/Logs/oxy-mirrors.log (the LaunchAgent's). <root> is OXYHQ_ROOT, else the directory holding this Bloom checkout.
set -uo pipefail
while read -r var; do unset "$var"; done < <(env | sed -n 's/^\(GIT_[A-Z_]*\)=.*/\1/p')

# Run from a copy: the fast-forward of Bloom rewrites this file, and bash reads a script as it runs.
if [ -z "${OXY_MIRRORS_COPY:-}" ]; then
  copy=$(mktemp "${TMPDIR:-/tmp}/update-mirrors.XXXXXX")
  cp "$0" "${copy}"
  OXY_MIRRORS_COPY=${copy} OXY_MIRRORS_HOME="$(cd "$(dirname "$0")/.." && pwd)" exec bash "${copy}" "$@"
fi
trap 'rm -f "${OXY_MIRRORS_COPY}"' EXIT

dry=false
[ "${1:-}" = --dry-run ] && dry=true
bloom="$(cd "$(git -C "${OXY_MIRRORS_HOME}" rev-parse --path-format=absolute --git-common-dir)/.." && pwd)"
root="${OXYHQ_ROOT:-$(dirname "${bloom}")}"
stuck_file="${root}/MIRRORS-STUCK.txt"
pending="${root}/.android-build/mirrors-rebuild-pending"
say() { echo "$(date '+%Y-%m-%dT%H:%M:%S%z') update-mirrors: $*"; }
# The log keeps its last 5,000 lines.
log="${HOME}/Library/Logs/oxy-mirrors.log"
if [ -f "${log}" ] && [ "$(wc -l <"${log}")" -gt 10000 ]; then
  tail -n 5000 "${log}" >"${log}.tmp" && mv "${log}.tmp" "${log}"
fi

# <path under root> <remote branch>. The Mention tree is the worktree its dev server serves (its bloom.json reaches Bloom and oxy
# by paths that assume Mention/.worktrees/<name>/packages/frontend).
mirrors=(
  "Bloom main"
  "Mention main"
  "Mention/.worktrees/bloom-migration-next-line main"
  "oxy main"
  "Allo main"
  "Inbox main"
  "Gemies bloom"
  "Peable bloom"
  "FAIRWallet bloom"
)
# The Bloom source checkout and the app mirrors each dev server serves.
served=" Bloom Gemies Mention/.worktrees/bloom-migration-next-line "

stuck=()
moved=()
for entry in "${mirrors[@]}"; do
  path=${entry% *}
  branch=${entry##* }
  dir="${root}/${path}"
  [ -e "${dir}/.git" ] || continue
  upstream="origin/${branch}"
  if ! nice -n 10 git -C "${dir}" fetch -q --prune origin 2>/dev/null; then
    say "${path}: fetch failed (offline?); left as it is."
    continue
  fi
  if ! git -C "${dir}" rev-parse -q --verify "${upstream}^{commit}" >/dev/null; then
    stuck+=("${path}: ${upstream} does not exist")
    continue
  fi
  head=$(git -C "${dir}" rev-parse HEAD)
  target=$(git -C "${dir}" rev-parse "${upstream}")
  current=$(git -C "${dir}" symbolic-ref -q --short HEAD || echo "(detached)")
  if [ "${current}" != "${branch}" ] && [ "${current}" != "(detached)" ]; then
    stuck+=("${path}: on branch ${current}, not ${branch}; a mirror follows ${upstream}")
    continue
  fi
  if [ -n "$(git -C "${dir}" status --porcelain --untracked-files=no)" ]; then
    stuck+=("${path}: tracked files are edited here ($(git -C "${dir}" status --porcelain --untracked-files=no | wc -l | tr -d ' ') files); a mirror is read-only, move the work to a worktree")
    continue
  fi
  [ "${head}" = "${target}" ] && continue
  if ! git -C "${dir}" merge-base --is-ancestor "${head}" "${target}"; then
    stuck+=("${path}: HEAD ${head:0:9} has commits ${upstream} does not; a mirror holds no local commits")
    continue
  fi
  if ${dry}; then
    say "${path}: would fast-forward ${head:0:9} -> ${target:0:9} (${upstream})."
    continue
  fi
  if nice -n 10 git -C "${dir}" merge --ff-only -q "${target}" 2>/dev/null; then
    say "${path}: ${head:0:9} -> ${target:0:9} (${upstream})."
    [[ "${served}" == *" ${path} "* ]] && moved+=("${path}")
  else
    stuck+=("${path}: the fast-forward to ${upstream} failed (an untracked file in the way?)")
  fi
done

# A mirror holds no build output: a `cargo build` run in the Bloom mirror left a branch's compiler at Bloom/target/debug/bloom,
# which other agents took for main's. Agents build in their worktree's own target/; one found here goes, unless a process
# still runs from it (then it is named, and goes on a later run).
mirror_target="${root}/Bloom/target"
if [ -d "${mirror_target}" ] && ! ${dry}; then
  if users=$(pgrep -f "${mirror_target}/" | tr '\n' ' ') && [ -n "${users}" ]; then
    stuck+=("Bloom: target/ holds a build (pid ${users}runs from it); build in your worktree's own target/, never in the mirror")
  else
    rm -rf "${mirror_target}"
    say "removed ${mirror_target}: a mirror holds no build output (build in your worktree's own target/)."
  fi
fi
[ -f "${pending}" ] && stuck+=("the last scripts/rebuild-shared-binary.sh failed (see ~/Library/Logs/oxy-mirrors.log); it is tried again every 10 minutes")
if [ "${#stuck[@]}" -gt 0 ]; then
  {
    echo "Mirrors this Mac's updater (Bloom scripts/update-mirrors.sh) left alone at $(date '+%Y-%m-%dT%H:%M:%S%z')."
    echo "A mirror is read-only: move any work there to a worktree, then let the updater fast-forward it."
    printf '%s\n' "${stuck[@]}"
  } >"${stuck_file}.tmp"
  if ! cmp -s "${stuck_file}.tmp" "${stuck_file}" 2>/dev/null; then
    say "STUCK: $(printf '%s; ' "${stuck[@]}")"
  fi
  if ${dry}; then rm -f "${stuck_file}.tmp"; else mv "${stuck_file}.tmp" "${stuck_file}"; fi
elif [ -f "${stuck_file}" ] && ! ${dry}; then
  rm -f "${stuck_file}"
  say "every mirror is clean again."
fi

# A rebuild that failed is tried again on the next run at least 10 minutes later (the pending marker), not every minute.
retry=false
[ -n "$(find "${pending}" -maxdepth 0 -mmin +10 2>/dev/null)" ] && retry=true
if ! ${dry} && { [ "${#moved[@]}" -gt 0 ] || ${retry}; }; then
  # A different app moving during the cooldown must neither retry nor clear a pending failure.
  # An empty marker from the previous updater meant a full rebuild.
  deferred=()
  if [ -f "${pending}" ]; then
    previous="$(cat "${pending}")"
    for path in $served; do
      [[ " ${previous:-$served} " == *" $path "* && " ${moved[*]:-} " != *" $path "* ]] || continue
      if $retry; then moved+=("$path"); else deferred+=("$path"); fi
    done
  fi
  say "refreshing dev servers for ${moved[*]}."
  mkdir -p "$(dirname "${pending}")"
  if BLOOM_MOVED="${moved[*]}" BLOOM_REBUILD_NICE=10 bash "${bloom}/scripts/rebuild-shared-binary.sh"; then
    if [ "${#deferred[@]}" -eq 0 ]; then rm -f "${pending}"; fi
  else
    if [ "${#deferred[@]}" -gt 0 ]; then moved+=("${deferred[@]}"); fi
    printf '%s\n' "${moved[*]}" >"${pending}"
    say "FAILED: scripts/rebuild-shared-binary.sh; tried again in 10 minutes."
    echo "the last scripts/rebuild-shared-binary.sh failed at $(date '+%Y-%m-%dT%H:%M:%S%z') (see ~/Library/Logs/oxy-mirrors.log)" >>"${stuck_file}"
  fi
fi
exit 0
