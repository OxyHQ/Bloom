#!/usr/bin/env bash
# The only sanctioned way to rebuild the shared dev binary and restart the owner's dev servers (Mention on 4350, Gemies on 4317).
#
# Agents restarted those servers with old binaries: one built from an outdated tree served an old `floating.ts`. This script, under
# one machine-wide lock:
#   1. considers the apps whose mirrors moved (all for a manual invocation), and source apps when Bloom moved;
#   2. starts each app with its own verified Bun toolchain independently of the source build;
#   3. only for source apps or --no-restart, checks the shared Bloom mirror is clean, refuses a downgrade,
#      builds from it and stamps the resulting shared binary;
#   4. starts the selected source apps with that binary. A failed restart remains pending in update-mirrors.sh.
#
#   scripts/rebuild-shared-binary.sh                 refresh both apps
#   scripts/rebuild-shared-binary.sh --no-restart    check and build only
#
# The lock: $SHARED_BINARY_LOCK (default <root>/.android-build/shared-binary.lock, a mkdir directory holding its holder's pid);
# a dead holder is reaped, and after $SHARED_BINARY_LOCK_WAIT minutes (default 30) the script fails saying who holds it.
# cargo comes from PATH, else the owner's Bloom toolchain under <root>/.android-build/bloom-toolchain.
set -euo pipefail
while read -r var; do unset "$var"; done < <(env | sed -n 's/^\(GIT_[A-Z_]*\)=.*/\1/p')

restart=true
for arg in "$@"; do
  case "$arg" in
    --no-restart) restart=false ;;
    *) echo "rebuild-shared-binary: unknown argument $arg" >&2; exit 2 ;;
  esac
done

say() { echo "rebuild-shared-binary: $*" >&2; }
here="$(cd "$(dirname "$0")/.." && pwd)"
shared="$(cd "$(git -C "$here" rev-parse --path-format=absolute --git-common-dir)/.." && pwd)"
root="${OXYHQ_ROOT:-$(dirname "$shared")}"
toolchain="$root/.android-build/bloom-toolchain"
target="${BLOOM_SHARED_TARGET:-$toolchain/dev-dots-target}"
bin="$target/debug/bloom"
stamp="$target/debug/bloom.stamp"
if [[ -z "${BLOOM_DEV_LOG_DIR:-}" ]]; then
  BLOOM_DEV_LOG_DIR="/Users/nate/.claude/jobs/50398467/tmp"
  [[ -d "$BLOOM_DEV_LOG_DIR" ]] || BLOOM_DEV_LOG_DIR="$root/.android-build/dev-logs"
fi
servers=(
  "4350:Mention/.worktrees/bloom-migration-next-line:packages/frontend"
  "4317:Gemies:packages/native"
)

# The lock (the same protocol as the Android checks' .android-build/android-check.lock): a directory made with mkdir, holding the
# pid and start time of its holder and what it does; a holder no longer running is reaped under <lock>.reap.
started_of() { ps -o lstart= -p "$1" 2>/dev/null || true; }
lock_stale() {
  local pid
  pid="$(cat "$1/pid" 2>/dev/null || true)"
  if [[ -z "$pid" ]]; then
    [[ -n "$(find "$1" -maxdepth 0 -mmin +30 2>/dev/null)" ]]
  else
    [[ "$(started_of "$pid")" != "$(cat "$1/started" 2>/dev/null || true)" ]]
  fi
}
lock="${SHARED_BINARY_LOCK:-$root/.android-build/shared-binary.lock}"
wait_min="${SHARED_BINARY_LOCK_WAIT:-30}"
start=$SECONDS
next=0
mkdir -p "$(dirname "$lock")"
until mkdir "$lock" 2>/dev/null; do
  if lock_stale "$lock"; then
    [[ -z "$(find "$lock.reap" -maxdepth 0 -mmin +1 2>/dev/null)" ]] || rmdir "$lock.reap" 2>/dev/null || true
    if mkdir "$lock.reap" 2>/dev/null; then
      if lock_stale "$lock"; then
        say "reaping $lock, left by pid $(cat "$lock/pid" 2>/dev/null || echo '?')"
        rm -rf "$lock"
      fi
      rmdir "$lock.reap" 2>/dev/null || true
    fi
    continue
  fi
  holder="pid $(cat "$lock/pid" 2>/dev/null || echo '?') ($(cat "$lock/what" 2>/dev/null || echo '?'))"
  if (( SECONDS - start >= wait_min * 60 )); then
    say "FAILED: $lock is still held after ${wait_min} min by $holder; nothing was rebuilt. Run it again when it is free."
    exit 1
  fi
  if (( SECONDS >= next )); then
    say "waiting for $lock: $holder holds it; $((SECONDS - start)) s so far, up to ${wait_min} min."
    next=$((SECONDS + 60))
  fi
  sleep 2
done
echo $$ >"$lock/pid"
started_of $$ >"$lock/started"
echo "rebuild-shared-binary from $here" >"$lock/what"
# bash 3.2 (macOS's) exits 0 on an unbound variable when an EXIT trap is set: only a run that reaches its end succeeds.
finished=false
trap '[[ "$(cat "$lock/pid" 2>/dev/null || true)" != "$$" ]] || rm -rf "$lock"; [[ $finished == true ]] || exit 1' EXIT

# The updater passes the changed mirror paths, including any still awaiting a retry.
# A manual invocation has no filter. Compare the successful app and compiler revisions
# as well so a retry of a mixed batch leaves its healthy servers running.
moved="${BLOOM_MOVED:-}"
affected() { [[ -z "$moved" || " $moved " == *" $1 "* ]]; }
start_server() {
  local port="$1" dir="$2" compiler="$3" revision="$4" app="$5" record="$BLOOM_DEV_LOG_DIR/dev$1.stamp"
  local pids log args
  # The `bloom dev web --port <port>` processes themselves (not the shells that started them), and whatever listens there.
  pids="$( {
    ps -axo pid=,args= | awk -v p="$port" '($2 ~ /(^|\/)bloom(c(\.[^\/]*)?)?$/) && $3 == "dev" && $4 == "web" && $0 ~ ("--port " p "( |$)") { print $1 }'
    lsof -nP -iTCP:"$port" -sTCP:LISTEN -t 2>/dev/null || true
  } | sort -u)" || return 1
  if [[ -n "$pids" ]]; then
    say "stopping what serves $port (pid $(echo $pids))…"
    kill $pids 2>/dev/null || true
    for _ in $(seq 1 20); do lsof -nP -iTCP:"$port" -sTCP:LISTEN -t >/dev/null 2>&1 || break; sleep 0.5; done
    lsof -nP -iTCP:"$port" -sTCP:LISTEN -t 2>/dev/null | xargs kill -9 2>/dev/null || true
  fi
  log="$BLOOM_DEV_LOG_DIR/dev$port.log"
  echo "=== $(date '+%Y-%m-%dT%H:%M:%S%z') rebuild-shared-binary: $revision ($compiler)" >>"$log" || return 1
  args=(dev web --port "$port")
  # Mention previews its own release services, including after a mirror update.
  if [[ "$port" == 4350 ]]; then args+=(--release); fi
  (cd "$dir" && nohup "$compiler" "${args[@]}" >>"$log" 2>&1 </dev/null &)
  for _ in $(seq 1 240); do lsof -nP -iTCP:"$port" -sTCP:LISTEN -t >/dev/null 2>&1 && break; sleep 0.5; done
  if lsof -nP -iTCP:"$port" -sTCP:LISTEN -t >/dev/null 2>&1; then
    printf 'app %s\ncompiler %s\ncommand %s %s\n' "$app" "$revision" "$compiler" "${args[*]}" >"$record" || return 1
    say "serving $dir on $port with $revision (log $log)."
  else
    say "FAILED: nothing listens on $port after 120 s; see $log."
    return 1
  fi
}

failed=false
source_servers=()
if $restart; then
  mkdir -p "$BLOOM_DEV_LOG_DIR"
  for server in "${servers[@]}"; do
    IFS=: read -r port mirror relative <<<"$server"
    dir="$root/$mirror/$relative"
    [[ -d "$dir" ]] || { say "no $dir; the server on $port is not started."; continue; }
    record="$BLOOM_DEV_LOG_DIR/dev$port.stamp"
    # A missing manifest or lock must never switch a previously installed app to the source CLI.
    packaged=false
    if [[ -f "$dir/toolchain/package.json" || -f "$dir/toolchain/bun.lock" ]] ||
       grep -Fq 'compiler @oxy.so/bloom-language-compiler@' "$record" 2>/dev/null; then
      packaged=true
    fi
    if ! affected "$mirror"; then
      if $packaged || ! affected Bloom; then continue; fi
    fi

    app="$(git -C "$dir" rev-parse HEAD)"
    if [[ -n "$moved" && -f "$record" ]] && grep -Fxq "app $app" "$record" &&
       { $packaged || grep -Fxq "compiler Bloom checkout $(git -C "$shared" rev-parse HEAD)" "$record"; } &&
       lsof -nP -iTCP:"$port" -sTCP:LISTEN -t >/dev/null 2>&1; then
      continue
    fi
    if ! $packaged; then
      source_servers+=("$port:$dir")
      continue
    fi
    if ! version="$(bash "$here/scripts/prepare-dev-toolchain.sh" "$dir/toolchain")"; then
      say "FAILED: cannot prepare the toolchain for $mirror; leaving $port running."
      failed=true
      continue
    fi
    start_server "$port" "$dir" "$dir/toolchain/node_modules/.bin/bloom" "@oxy.so/bloom-language-compiler@$version" "$app" || failed=true
  done
  if [[ ${#source_servers[@]} -eq 0 ]]; then
    if $failed; then exit 1; fi
    finished=true
    exit 0
  fi
fi

if ! command -v cargo >/dev/null 2>&1 && [[ -x "$toolchain/cargo/bin/cargo" ]]; then
  export CARGO_HOME="$toolchain/cargo" RUSTUP_HOME="$toolchain/rustup" PATH="$toolchain/cargo/bin:$toolchain/node24/bin:$PATH"
fi
command -v cargo >/dev/null 2>&1 || { say "cargo is not on PATH"; exit 1; }

# 1. The shared checkout is a read-only mirror: nothing edited there.
cd "$shared"
if [[ -n "$(git status --porcelain --untracked-files=no)" ]]; then
  say "FAILED: tracked files are edited in ${shared}, a read-only mirror of origin/main; move that work to a worktree (scripts/update-mirrors.sh names it in MIRRORS-STUCK.txt)."
  exit 1
fi
head="$(git rev-parse HEAD)"

# 2. Never a binary older than the one there.
if [[ -f "$stamp" ]]; then
  built="$(sed -n 's/^commit //p' "$stamp")"
  # Contained: the stamp's commit is an ancestor of HEAD, or a commit of HEAD's first-parent line has its exact tree
  # (a squash through the merge queue holds a branch's tree under another commit, as the bloom line's last sync did).
  contained() {
    git merge-base --is-ancestor "$1" "$2" 2>/dev/null && return 0
    local tree
    tree="$(git rev-parse --verify --quiet "$1^{tree}")" || return 1
    # The whole list, then the match: grep -q closing the pipe early fails it under pipefail (SIGPIPE).
    [[ $'\n'"$(git log --first-parent -n 400 --format=%T "$2")"$'\n' == *$'\n'"$tree"$'\n'* ]]
  }
  if [[ -n "$built" && "$built" != "$head" ]] && ! contained "$built" "$head"; then
    say "FAILED: the binary in $target was built from Bloom ${built:0:9}, which $shared at ${head:0:9} does not contain; rebuilding would downgrade it. Bring the checkout up to that commit first."
    exit 1
  fi
fi

# 3. The build, from this checkout.
say "building Bloom ${head:0:9} from ${shared} into ${target}…"
touch compiler/crates/lang/build.rs
# The mirror updater asks for a low-priority build (BLOOM_REBUILD_NICE); the servers below start at normal priority.
CARGO_TARGET_DIR="$target" nice -n "${BLOOM_REBUILD_NICE:-0}" cargo build -p bloomc -p bloom_native --bins --locked --offline
{
  echo "commit $head"
  echo "subject $(git log -1 --format=%s HEAD | cut -c1-120)"
  echo "changed $(git status --porcelain | wc -l | tr -d ' ') files in the working tree"
  echo "built $(date '+%Y-%m-%dT%H:%M:%S%z')"
} >"$stamp"
say "built: $(tr '\n' ';' <"$stamp")"

if $restart; then
  for server in "${source_servers[@]}"; do
    dir="${server#*:}"
    start_server "${server%%:*}" "$dir" "$bin" "Bloom checkout $head" "$(git -C "$dir" rev-parse HEAD)" || failed=true
  done
fi
if $failed; then exit 1; fi
finished=true
