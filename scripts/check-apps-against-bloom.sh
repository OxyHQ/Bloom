#!/usr/bin/env bash
# Checks the apps that build on Bloom (each one's `main`, Gemies' app on its `bloom` branch) against THIS Bloom: the inverse of the
# apps' own scripts/check-bloom-against-origin.sh. A Bloom change that breaks an app's main (a callback's type changed under it, a
# name removed) fails here, before it lands, instead of breaking that app's next build: Bloom#2046 changed the stories viewer's
# `onReply` to `async -> Bool` and every Mention build failed until Mention's own change landed. A change an app must follow lands
# in steps instead: the new API beside the old (the old one deprecated), the apps moved to it, then the old one removed.
#
# Each app gets a tree of its own, laid out as its bloom.json paths expect, every repository a real directory under it:
#   <tree>/Bloom                     this repository at HEAD (a detached worktree: committed work only)
#   the app at its line (each one's `main`, Gemies' app on its `bloom`; Mention's in <tree>/Mention/.worktrees/app, with
#   <tree>/Mention/.worktrees/oxy -> ../../oxy)
#   every other repository it reads by path (oxy, Allo, Gemies, Clarity) at the commit the APP pins (`pins/<Repo>.pin` beside its
#   bloom.json; oxy docs/engineering/build-and-deploy.md#the-sdk-pins), never at that repository's head: another SDK's change
#   reaches an app only through its pin bump, so it can never fail Bloom's queue (Allo#458 made a parameter required, Mention's
#   main had a caller without it, and this guard, reading Allo's main, held every Bloom pull request). An app with no pin for a
#   repository yet reads its line's head, and says so.
# and runs `bloom check` in each app on the platforms it ships (the language's checks, the DOM and the Compose emitters; no kotlinc):
# Mention's frontend, Gemies' native app and Allo's frontend on the web and Android, oxy's accounts app on the web.
#
#   BLOOM=target/debug/bloom scripts/check-apps-against-bloom.sh          CI (validate.yml's `apps` job): shallow clones from GitHub
#   BLOOM=… APPS_FROM=~/Developer/OxyHQ scripts/check-apps-against-bloom.sh   by hand: clones of the local checkouts (hard links, no
#                                                                          network beyond them), at their origin's branch
#   APPS="Mention Gemies" …                                                only those (Mention, Gemies, Allo, oxy)
#   ANDROID_KOTLIN_APPS="Mention" …                                       and those apps' Android Kotlin compiled too (`bloom build android
#                                                                          --check-only`: the generated project's `:app:compileDebugKotlin`),
#                                                                          with the JDK, the SDK and Gradle 9.4.1 of the environment
#                                                                          (BLOOM_GRADLE or GRADLE_HOME, else `gradle` on PATH)
#
# `bloom check --platform android` runs the Compose emitter but no kotlinc, so a Kotlin the emitter writes wrong passes it: QRCodeView's
# dots style (Bloom#2057) returned a corner token the emitter named `Corner.xxs`, which no runtime class has, and every Android app with a
# QR (oxy's sign-in code in Mention) failed to compile after it merged, this guard green. Bloom's CI compiles Mention's Android app with
# ANDROID_KOTLIN_APPS (.github/actions/android-native-check, where the Android toolchain and Gradle's dependency cache are).
set -euo pipefail
here=$(cd "$(dirname "$0")/.." && pwd)
bloom=$(cd "$(dirname "${BLOOM:?set BLOOM to the bloom binary built from this Bloom}")" && pwd)/$(basename "$BLOOM")
apps="${APPS:-Mention Gemies Allo oxy}"
kotlin_apps=" ${ANDROID_KOTLIN_APPS:-} "
from="${APPS_FROM:-}"
root=$(mktemp -d)
trees=()
cleanup() {
  for tree in "${trees[@]:-}"; do
    [ -z "$tree" ] || git -C "$here" worktree remove --force "$tree" >/dev/null 2>&1 || true
  done
  rm -rf "$root"
}
trap cleanup EXIT
say() { echo "check-apps-against-bloom: $*" >&2; }

# repo, what (a branch or a commit), where it goes
fetch() {
  local repo="$1" what="$2" dest="$3"
  mkdir -p "$(dirname "$dest")"
  if [ -n "$from" ] && [ -d "$from/$repo/.git" ]; then
    git clone -q --shared --no-checkout "$from/$repo" "$dest"
    if [[ "$what" =~ ^[0-9a-f]{40}$ ]]; then
      git -C "$dest" cat-file -e "$what^{commit}" 2>/dev/null || git -C "$dest" fetch -q "https://github.com/OxyHQ/$repo.git" "$what"
      git -C "$dest" checkout -q --detach "$what"
    else
      git -C "$dest" fetch -q "$from/$repo" "refs/remotes/origin/$what"
      git -C "$dest" checkout -q --detach FETCH_HEAD
    fi
  elif [[ "$what" =~ ^[0-9a-f]{40}$ ]]; then
    git init -q "$dest"
    git -C "$dest" fetch -q --depth 1 "https://github.com/OxyHQ/$repo.git" "$what"
    git -C "$dest" checkout -q --detach FETCH_HEAD
  else
    git clone -q --depth 1 --branch "$what" "https://github.com/OxyHQ/$repo.git" "$dest"
  fi
}
line() { case "$1" in Gemies) echo bloom ;; *) echo main ;; esac; }

# app: its repository's place in its tree, its folder, the repositories it reads by path, and the platforms it ships
app_place() { case "$1" in Mention) echo Mention/.worktrees/app ;; Gemies) echo Gemies ;; Allo) echo Allo ;; oxy) echo oxy ;; *) say "unknown app $1"; exit 2 ;; esac; }
app_folder() { case "$1" in Mention) echo packages/frontend ;; Gemies) echo packages/native ;; Allo) echo packages/frontend ;; oxy) echo packages/accounts/bloom ;; esac; }
app_reads() { case "$1" in Mention) echo "oxy Gemies Allo Clarity" ;; Gemies) echo oxy ;; Allo) echo oxy ;; oxy) echo Gemies ;; esac; }
app_platforms() {
  case "$1" in
    oxy) echo web ;;
    *) echo web,android ;;
  esac
}

# The tree of one app; its folder in `laid` (not a subshell: the Bloom worktree goes into `trees`, for the cleanup).
lay_out() {
  local app="$1" tree="$root/$1" place folder dep pin what
  place=$(app_place "$app")
  folder=$(app_folder "$app")
  git -C "$here" worktree add -q --detach "$tree/Bloom" HEAD
  trees+=("$tree/Bloom")
  fetch "$app" "$(line "$app")" "$tree/$place"
  [ "$app" != Mention ] || ln -s ../../oxy "$tree/Mention/.worktrees/oxy"
  for dep in $(app_reads "$app"); do
    pin="$tree/$place/$folder/pins/$dep.pin"
    if [ -f "$pin" ]; then
      what=$(tr -d '[:space:]' <"$pin")
      [[ "$what" =~ ^[0-9a-f]{40}$ ]] || { say "$app: $folder/pins/$dep.pin holds no commit"; exit 1; }
    else
      what=$(line "$dep")
      say "$app pins no $dep yet: its $what head"
    fi
    fetch "$dep" "$what" "$tree/$dep"
  done
  laid="$tree/$place/$folder"
}

failed=()
for app in $apps; do
  lay_out "$app"
  dir="$laid"
  # This guard must exercise the UI from this change, even for apps whose normal builds resolve BloomUI and BloomSocial from a
  # locked, installed release.
  export BLOOM_SDK_ROOT="$root/$app/Bloom"
  say "$app ($(git -C "$dir" rev-parse --short HEAD)) against Bloom $(git -C "$here" rev-parse --short HEAD)…"
  if ! (cd "$dir" && "$bloom" check --platform "$(app_platforms "$app")"); then
    failed+=("$app")
  elif [[ "$kotlin_apps" == *" $app "* ]]; then
    started=$SECONDS
    if (cd "$dir" && "$bloom" build android --check-only); then
      say "$app: ok, its Android Kotlin compiles ($((SECONDS - started)) s)"
    else
      say "$app: kotlinc rejects its generated Kotlin (above)"
      failed+=("$app")
    fi
  else
    say "$app: ok"
  fi
done
if [ ${#failed[@]} -gt 0 ]; then
  say "FAILED: ${failed[*]} no longer check against this Bloom. Keep the API they use working (deprecate it beside the new one) until they move, then remove it."
  exit 1
fi
say "every app checks against this Bloom."
