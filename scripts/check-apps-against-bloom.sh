#!/usr/bin/env bash
# Checks the apps that build on Bloom (each one's `main`, Gemies' app on its `bloom` branch) against THIS Bloom: the inverse of the
# apps' own scripts/check-bloom-against-origin.sh. A Bloom change that breaks an app's main (a callback's type changed under it, a
# name removed) fails here, before it lands, instead of breaking that app's next build: Bloom#2046 changed the stories viewer's
# `onReply` to `async -> Bool` and every Mention build failed until Mention's own change landed. A change an app must follow lands
# in steps instead: the new API beside the old (the old one deprecated), the apps moved to it, then the old one removed.
#
# It lays out the tree the apps' bloom.json paths expect, every repository a real directory under one root:
#   <root>/Bloom                     this repository at HEAD (a detached worktree: committed work only)
#   <root>/oxy, <root>/Allo, <root>/Clarity   their main (Clarity's SDK is a dependency of Mention's);   <root>/Gemies   its bloom branch
#   <root>/Mention/.worktrees/app    Mention's main;          <root>/Mention/.worktrees/oxy -> ../../oxy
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
cleanup() {
  git -C "$here" worktree remove --force "$root/Bloom" >/dev/null 2>&1 || true
  rm -rf "$root"
}
trap cleanup EXIT
say() { echo "check-apps-against-bloom: $*" >&2; }

git -C "$here" worktree add -q --detach "$root/Bloom" HEAD
# This guard must exercise the UI from this change, even for apps whose normal
# builds resolve BloomUI and BloomSocial from a locked, installed release.
export BLOOM_SDK_ROOT="$root/Bloom"

# repo, branch, where it goes
fetch() {
  local repo="$1" branch="$2" dest="$3"
  mkdir -p "$(dirname "$dest")"
  if [ -n "$from" ] && [ -d "$from/$repo/.git" ]; then
    git clone -q --shared --no-checkout "$from/$repo" "$dest"
    git -C "$dest" fetch -q "$from/$repo" "refs/remotes/origin/$branch"
    git -C "$dest" checkout -q --detach FETCH_HEAD
  else
    git clone -q --depth 1 --branch "$branch" "https://github.com/OxyHQ/$repo.git" "$dest"
  fi
}
fetch oxy main "$root/oxy"
fetch Gemies bloom "$root/Gemies"
fetch Allo main "$root/Allo"
fetch Clarity main "$root/Clarity"
fetch Mention main "$root/Mention/.worktrees/app"
ln -s ../../oxy "$root/Mention/.worktrees/oxy"

# app: its folder, and the platforms it ships
app_dir() {
  case "$1" in
    Mention) echo "$root/Mention/.worktrees/app/packages/frontend" ;;
    Gemies) echo "$root/Gemies/packages/native" ;;
    Allo) echo "$root/Allo/packages/frontend" ;;
    oxy) echo "$root/oxy/packages/accounts/bloom" ;;
    *) say "unknown app $1"; exit 2 ;;
  esac
}
app_platforms() {
  case "$1" in
    oxy) echo web ;;
    *) echo web,android ;;
  esac
}

failed=()
for app in $apps; do
  dir=$(app_dir "$app")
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
