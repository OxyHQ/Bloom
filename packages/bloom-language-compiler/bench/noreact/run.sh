#!/usr/bin/env bash
# ADR 0004's web gate for one screen: the React path and the DOM renderer built from the same
# `.bloom` source, sized, then measured in Chrome (interleaved runs, CPU ×4) with `--gate`.
#
#   bench/noreact/run.sh <built Bloom checkout> [View] [runs]
#
# The checkout gives the React path its built packages (`bun run build` at its root and in
# packages/bloom-language, the compiler's addon built) and its node_modules; this checkout's
# `bloom` binary (target/debug or target/release) builds the DOM path. Runs are chunked: this
# machine's CPU is unstable under long multi-core load, so a crashed run is rerun alone.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
bloom_checkout="$(cd "$1" && pwd)"
view="${2:-Settings/NotificationSettings}"
runs="${3:-10}"
compiler="$here/../.."
bloom_bin="$compiler/target/release/bloom"
[ -x "$bloom_bin" ] || bloom_bin="$compiler/target/debug/bloom"
# On disk, not in /tmp (RAM on the bench machine): the builds, and Chrome's profiles.
out="${BENCH_OUT:-$HOME/.cache/bloom-noreact-bench}"
export TMPDIR="$out/tmp"
mkdir -p "$TMPDIR"

export NODE_PATH="$bloom_checkout/node_modules"

(cd "$here/app" && "$bloom_bin" build web --renderer dom --view "$view")
rm -rf "$out/dom" && cp -r "$here/app/.bloom/dist/web" "$out/dom"
# The bench package installs no Bloom: the face comes from the checkout, as the React path's does.
if [ ! -f "$out/dom/InterVariable.woff2" ]; then
  cp "$bloom_checkout/src/fonts/assets/InterVariable.woff2" "$out/dom/"
  { echo "@font-face{font-family:Inter;src:url(InterVariable.woff2) format('woff2');font-weight:100 900;font-display:swap}"; cat "$out/dom/bloom.css"; } > "$out/dom/bloom.css.tmp"
  mv "$out/dom/bloom.css.tmp" "$out/dom/bloom.css"
fi
# Bloom's display face, where the page's stylesheet names it (a dialog's or an empty state's title).
if grep -q BlomusModernus "$out/dom/bloom.css" && [ ! -f "$out/dom/BlomusModernus-Regular.woff2" ]; then
  cp "$bloom_checkout/src/fonts/assets/BlomusModernus-Regular.woff2" "$bloom_checkout/src/fonts/assets/BlomusModernus-Bold.woff2" "$out/dom/"
  {
    echo "@font-face{font-family:BlomusModernus;src:url(BlomusModernus-Regular.woff2) format('woff2');font-weight:400;font-display:swap}"
    echo "@font-face{font-family:BlomusModernus;src:url(BlomusModernus-Bold.woff2) format('woff2');font-weight:700;font-display:swap}"
    cat "$out/dom/bloom.css"
  } > "$out/dom/bloom.css.tmp"
  mv "$out/dom/bloom.css.tmp" "$out/dom/bloom.css"
fi
node "$here/build-react.mjs" --bloom "$bloom_checkout" --package "$here/app" --view "$view" --out "$out/react" >/dev/null
echo "React path:" && node "$here/size.mjs" "$out/react" | head -1
echo "DOM renderer:" && node "$here/size.mjs" "$out/dom" | head -1
node "$here/parity.mjs" --react "$out/react" --dom "$out/dom" --json "$out/parity.json" | tail -1
# A screen whose dialog opens on a press: the dialog open, against the React path (what is on its
# panel paints on its panel), at one level per channel. AddPanel's is open as it loads.
case "$view" in
  Settings/DialogControls) node "$here/parity.mjs" --react "$out/react" --dom "$out/dom" --open "Edit settings" --rgb 1 | tail -1 ;;
  Settings/Confirm) node "$here/parity.mjs" --react "$out/react" --dom "$out/dom" --open "Delete draft" --rgb 1 | tail -1 ;;
esac
# A dialog drawn from `.title`, `.message` and `.buttons`: open, against the React path, and what
# each action does.
if [ "$view" = "Settings/Confirm" ]; then node "$here/verify-confirm.mjs" --react "$out/react" --dom "$out/dom" | tail -1; fi
# A screen with a dialog: its dismissal, focus, IME and scroll in Chrome.
if [ "$view" = "Settings/AddPanel" ]; then node "$here/verify-dialog.mjs" --dom "$out/dom" | tail -1; fi
# A screen with a select: its list open, against the React path, and its keys and dismissal.
case "$view" in
  Settings/AddPanel) node "$here/verify-listbox.mjs" --react "$out/react" --dom "$out/dom" --trigger Source | tail -1 ;;
  Settings/DeckSettings) node "$here/verify-listbox.mjs" --react "$out/react" --dom "$out/dom" --trigger "Sort replies" | tail -1 ;;
esac
# A screen with a menu: its panel open, against the React path, and its keys and dismissal.
if [ "$view" = "Settings/Menus" ]; then node "$here/verify-menu.mjs" --react "$out/react" --dom "$out/dom" | tail -1; fi
# A screen with places to go: each press loads its URL in this tab (the DOM's `$navigate`).
if [ "$view" = "Settings/Navigate" ]; then node "$here/verify-navigate.mjs" --dom "$out/dom" | tail -1; fi
# A screen whose presses change what it draws: each step's texts on both paths, in place.
if [ "$view" = "Settings/Unwrapped" ]; then
  node "$here/verify-steps.mjs" --react "$out/react" --dom "$out/dom" --steps load,add,clear,forget,add \
    --expect '1:count=2 names' --expect '2:count=3 names' --expect '3:empty=An empty list of 0' \
    --expect '4:none=Nothing loaded' --expect '5:count=1 names' --expect '0:noted=No note' \
    --expect '1:noted=Has a note' --expect '4:noted=No note' --kept count | tail -1
fi
if [ "$view" = "Settings/Empty" ]; then
  node "$here/verify-steps.mjs" --react "$out/react" --dom "$out/dom" --steps retry,refresh \
    --expect '1:tries=Tried 1 times' --expect '2:tries=Tried 2 times' --kept tries | tail -1
fi
if [ "$view" = "Settings/Skeletons" ]; then
  node "$here/verify-steps.mjs" --react "$out/react" --dom "$out/dom" --steps toggle,toggle --expect '1:loaded=Two posts' | tail -1
fi
# A screen of avatars: a source swapped by a press, drawn again in place on both paths.
if [ "$view" = "Settings/Avatars" ]; then
  node "$here/verify-steps.mjs" --react "$out/react" --dom "$out/dom" --steps swap,swap \
    --expect '0:swapped=S' --expect '1:swapped=' --expect '2:swapped=S' --kept swapped | tail -1
fi
# A screen of avatar groups: who is in one swapped by a press, drawn again on both paths.
if [ "$view" = "Settings/AvatarGroups" ]; then
  node "$here/verify-steps.mjs" --react "$out/react" --dom "$out/dom" --steps swap,swap --kept swapped | tail -1
fi
# A screen of sparklines: a series swapped by a press, drawn again on both paths.
if [ "$view" = "Settings/Sparklines" ]; then
  node "$here/verify-steps.mjs" --react "$out/react" --dom "$out/dom" --steps next,next --kept swapped | tail -1
fi
# A screen of text fields: typing, a length cap, the reveal eye (pressed, and by Tab and Enter),
# Shift+Enter, Enter submitting and leaving the field, and a press on a disabled one, on both paths.
if [ "$view" = "Settings/TextFields" ]; then
  node "$here/verify-inputs.mjs" --react "$out/react" --dom "$out/dom" \
    --steps 'press:name;type:Ada;press:code;type:12345678;press:label:Show password;tab;key:Enter;press:submit;key:Shift+Enter;type:x;key:Enter;press:label:Disabled;press:name;key:Escape' \
    --expect '2:out=name=Ada code= submitted=0' --expect '4:out=name=Ada code=123456 submitted=0' \
    --expect '11:out=name=Adax code=123456 submitted=1' | tail -1
fi
# A screen of searches: typing, the clear button, Enter submitting, Tab to the clear button and Enter.
if [ "$view" = "Settings/Searches" ]; then
  node "$here/verify-inputs.mjs" --react "$out/react" --dom "$out/dom" \
    --steps 'press:topics;type:news;press:searchTextInputClearBtn;type:abc;key:Enter;press:search;tab;key:Enter;press:label:Search;type:z' \
    --expect '3:out=query= submitted=none cleared=1' --expect '5:out=query=abc submitted=abc cleared=1' | tail -1
fi
# A screen of list rows: a press on a row, on its trailing button, on its own body and avatar (theirs,
# not the row's, as on the React path), a disabled row, Tab and Enter and Space on the rows.
if [ "$view" = "Settings/ListItems" ]; then
  node "$here/verify-inputs.mjs" --react "$out/react" --dom "$out/dom" \
    --steps 'press:ana-link;press:follow;press:oxy;press:oxy-link;press:nobody;press:disabled-link;press:active-link;tab;key:Enter;tab;key: ;tab;tab;key:Enter;press:compact-link;press:label:A named row' \
    --expect '1:out=opened=ana follows=0' --expect '2:out=opened=ana follows=1' --expect '3:out=opened=ana follows=1' \
    --expect '4:out=opened=ana follows=1' --expect '6:out=opened=ana follows=1' --expect '7:out=opened=active follows=1' | tail -1
fi
# A screen of fields: typing into a field's text field, its error shown (the field invalid) and
# cleared, the reveal eye, a press on a disabled one, and Tab through them.
if [ "$view" = "Settings/Fields" ]; then
  node "$here/verify-inputs.mjs" --react "$out/react" --dom "$out/dom" \
    --steps 'press:identifier;type:ada;tab;type:secret12;press:check;press:identifier;press:clear;press:label:Show password;press:label:Disabled;tab;tab' \
    --expect '2:out=identifier=ada password=0' --expect '4:out=identifier=ada password=8' | tail -1
fi
# A screen of trust badges: a press on a badge that is a button (not the row's), on the row, and
# a score lowered to nothing, on both paths.
if [ "$view" = "Settings/TrustBadges" ]; then
  node "$here/verify-inputs.mjs" --react "$out/react" --dom "$out/dom" \
    --steps 'press:badge;press:row;press:lower;press:lower;press:lower;press:lower;tab;tab;key:Enter' \
    --expect '1:out=score=92 pressed=1 rows=0' --expect '2:out=score=92 pressed=1 rows=1' \
    --expect '6:out=score=-28 pressed=1 rows=1' | tail -1
fi
# A screen of action bars: a like toggled on and off (its count and pressed state with it), a
# repost and a save, Tab through the actions, and Enter on one, on both paths.
if [ "$view" = "Settings/ActionBars" ]; then
  node "$here/verify-inputs.mjs" --react "$out/react" --dom "$out/dom" \
    --steps 'press:like;press:repost;press:save;press:like;press:translate;tab;tab;key:Enter;press:send' \
    --expect '1:out=likes=42 liked=true reposted=true saved=false translated=false shares=0' \
    --expect '4:out=likes=41 liked=false reposted=false saved=true translated=false shares=0' \
    --expect '9:out=likes=41 liked=false reposted=false saved=true translated=true shares=1' | tail -1
fi
# A screen of offsets and alignments: an offset a state moves, there and back, on both paths.
if [ "$view" = "Settings/Offsets" ]; then
  node "$here/verify-inputs.mjs" --react "$out/react" --dom "$out/dom" \
    --steps 'press:nudge;press:nudge;tab;key:Enter' \
    --expect '1:out=nudged=true' --expect '2:out=nudged=false' | tail -1
fi
# A screen of images: a picture a state swaps, there and back, on both paths.
if [ "$view" = "Settings/Images" ]; then
  node "$here/verify-inputs.mjs" --react "$out/react" --dom "$out/dom" \
    --steps 'press:swap;press:swap' --expect '1:out=wide=false' --expect '2:out=wide=true' | tail -1
fi
node "$here/measure.mjs" --react "$out/react" --dom "$out/dom" --runs "$runs" --json "$out/measure.json" --gate
