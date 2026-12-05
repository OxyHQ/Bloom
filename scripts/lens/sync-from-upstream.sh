#!/usr/bin/env bash
# Pulls the glass menu engine from the upstream working tree, renames its package to Bloom's, and
# reapplies Bloom's own changes (patches/*.patch: themable row ink, the BloomLensMenu module name and Bloom's
# names for its lens prop and icon host, opening with rows that arrive as the menu opens, the closed event,
# warm-ups that run once per process rather than once per lens, and a base drawn as a group of glasses).
# It also takes the menu's JavaScript and the chrome's TypeScript; patches/menu/*.patch carries Bloom's changes to
# the menu's JavaScript (the same names, and those two props).
# split-engine.mjs then moves the engine (renderer, shaders, backdrop, jelly, springs, feedback, config) into the
# Gradle project android/lens-engine/, free of React Native and Expo; android/lens-expo/ keeps the Expo adapter.
# Usage: sync-from-upstream.sh [upstream-java-dir]
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
BLOOM_ROOT="$(cd "$HERE/../.." && pwd)"
UP="${1:-$HOME/expo-glass-custom-menu/modules/glass-menu-android/android/src/main/java/expo/modules/glassmenuandroid}"
DST="$BLOOM_ROOT/android/lens-expo/src/main/java/so/oxy/bloom/glassmenu"
[ -d "$UP" ] || { echo "upstream not found: $UP" >&2; exit 1; }
rm -rf "$DST"; mkdir -p "$DST"; cp -r "$UP/." "$DST/"
find "$DST" -name '*.kt' -exec perl -pi -e 's/expo\.modules\.glassmenuandroid/so.oxy.bloom.glassmenu/g' {} +
cd "$DST"
for p in "$HERE"/patches/*.patch; do patch -p1 --no-backup-if-mismatch < "$p"; done
# The TypeScript of the chrome (node layer, bar, header, toolbar, search and FAB, size classes). The call group is not taken.
TS_UP="${UP%/android/src/main/java/expo/modules/glassmenuandroid}/src/components/chrome"
TS_DST="$BLOOM_ROOT/src/lens/chrome"
if [ -d "$TS_UP" ]; then
  rm -rf "$TS_DST"; mkdir -p "$TS_DST"
  for f in surface-layer.ts interface.ts compositor-geometry.ts surface-nodes.tsx ios-tab-bar.tsx \
    glass-header.tsx glass-toolbar.tsx glass-search-fab.tsx glass-size-class.tsx; do
    cp "$TS_UP/$f" "$TS_DST/$f"
  done
  (cd "$TS_DST" && for p in "$HERE"/patches/chrome/*.patch; do patch -p1 < "$p"; done)
  # Bloom names its bars toolbars: upstream's glass-toolbar is the bottom one and its glass-header the top one.
  # Rename the bottom one first so the two names never meet.
  (cd "$TS_DST" && mv glass-toolbar.tsx glass-bottom-toolbar.tsx && mv glass-header.tsx glass-top-toolbar.tsx \
    && sed -i.bak -e 's/GlassToolbar/GlassBottomToolbar/g' -e 's/toolbarNodes/bottomToolbarNodes/g' glass-bottom-toolbar.tsx \
    && sed -i.bak -e 's/GlassHeader/GlassTopToolbar/g' -e 's/THeaderVariant/TTopToolbarVariant/g' -e 's/headerNodes/topToolbarNodes/g' glass-top-toolbar.tsx \
    && rm -f ./*.bak)
fi
# The menu's JavaScript, verbatim: the Menu, its trigger and trigger button, its content, rows, labels, separators,
# submenus and action rows, the icon host, the context, constants and interface (upstream src/ without its web files
# and its chrome, taken above), and the module's entry. Bloom's changes are patches/menu/*.patch.
MODULE_UP="${UP%/android/src/main/java/expo/modules/glassmenuandroid}"
MENU_DST="$BLOOM_ROOT/src/lens/menu"
rm -rf "$MENU_DST"; mkdir -p "$MENU_DST"
(cd "$MODULE_UP/src" && find . -type f \( -name '*.ts' -o -name '*.tsx' \) ! -name '*.web.ts' ! -name '*.web.tsx' \
  ! -path './components/chrome/*' -print0 | while IFS= read -r -d '' file; do
    mkdir -p "$MENU_DST/$(dirname "$file")"
    cp "$file" "$MENU_DST/$file"
  done)
# The entry sits beside src/ upstream and inside it here: its imports drop the `src/` segment.
sed 's#"\./src/#"./#' "$MODULE_UP/index.ts" > "$MENU_DST/index.ts"
(cd "$MENU_DST" && for p in "$HERE"/patches/menu/*.patch; do patch -p1 --no-backup-if-mismatch < "$p"; done)
# The engine (free of React Native) into android/lens-engine/, the Expo adapter left in android/lens-expo/.
node "$HERE/split-engine.mjs"
echo "synced from $UP"
