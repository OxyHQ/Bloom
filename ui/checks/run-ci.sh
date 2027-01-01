#!/usr/bin/env bash
# The shell's, SettingsDialog's, the top chrome stack's, the agent editor's, the chat cards', AgentTurn's, TripCard's, the calendars', the stepper's, the housing search's, the range slider's, the choice list's, Explore's parts', the map overlays', the housing filters' and BloomSocial's stories viewer's browser-level checks, for CI (a GitHub runner with Playwright's browser installed; never run on a person's machine): builds each check app with the compiler
# and runs its check against the build. Usage, from the repository's root, with `bloom` built (BLOOM=path/to/bloom) and `playwright-core` installed under $BLOOM_CHECK_REQUIRE's folder:
#   BLOOM=compiler/target/debug/bloom BLOOM_CHECK_REQUIRE=/tmp/pw/package.json ui/checks/run-ci.sh
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
bloom=$(cd "$(dirname "${BLOOM:?set BLOOM to the bloom binary}")" && pwd)/$(basename "$BLOOM")
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
fail=0
# One check per line, in alphabetical order, so a pull request adding one adds its own line: name, the check's app source, its script.
checks=(
  "Agent:AgentCreator:agent-creator.mjs"
  "Book:Booking:booking.mjs"
  "Cal:Calendars:calendars.mjs"
  "Cards:ChatCards:chat-cards.mjs"
  "Chrome:FloatingChrome:floating-chrome.mjs"
  "Controls:Controls:controls.mjs"
  "Deck:DeckShell:shell-deck.mjs"
  "Doc:DocumentShell:shell-doc.mjs"
  "Explore:ExploreParts:explore-parts.mjs"
  "Filters:StayFilters:stay-filters.mjs"
  "Floating:FloatingList:floating-list.mjs"
  "Home:HomeSearch:home-search.mjs"
  "Map:MapOverlays:map-overlays.mjs"
  "Panels:ShellPanels:shell-panels.mjs"
  "Settings:SettingsDialog:settings-dialog.mjs"
  "Stack:ChromeStack:chrome-stack.mjs"
  "Step:Stepper:stepper.mjs"
  "Turn:AgentTurn:agent-turn.mjs"
)
for entry in "${checks[@]}"; do
  IFS=: read -r name source script <<<"$entry"
  dir="$work/$name"
  mkdir -p "$dir/Sources/${name}Check"
  cp "$root/ui/checks/$source-App.bloom" "$dir/Sources/${name}Check/App.bloom"
  cat >"$dir/Package.bloom" <<PACKAGE
let package = Package(
  name: "${name}Check",
  platforms: [.iOS(17), .android(26), .web],
  dependencies: [
    .package("Bloom", from: "3.0.0"),
    .package("BloomUI", path: "$root/ui"),
  ],
  app: App(id: "so.bloom.shellcheck.$(echo "$name" | tr 'A-Z' 'a-z')", version: "0.1.0", build: 1, displayName: "${name}Check", schemes: ["shellcheck"]),
  targets: [.app("${name}Check", path: "Sources/${name}Check", dependencies: ["BloomUI"])]
)
PACKAGE
  (cd "$dir" && "$bloom" build web --renderer dom --view "${name}Check/App")
  mkdir -p "$work/shots"
  node "$root/ui/checks/$script" "$dir/.bloom/dist/web" "$work/shots" || fail=1
done
# BloomSocial's stories viewer, on the Stories example's sample people.
dir="$work/Stories"
mkdir -p "$dir/Sources/StoriesDemo"
cp "$root/examples/Stories/Sources/StoriesDemo/App.bloom" "$dir/Sources/StoriesDemo/App.bloom"
cat >"$dir/Package.bloom" <<PACKAGE
let package = Package(
  name: "StoriesDemo",
  platforms: [.iOS(17), .android(26), .web],
  dependencies: [
    .package("Bloom", from: "3.0.0"),
    .package("BloomSocial", path: "$root/ui/social"),
  ],
  app: App(id: "so.bloom.storiescheck", version: "0.1.0", build: 1, displayName: "Stories", schemes: ["stories"]),
  targets: [.app("StoriesDemo", path: "Sources/StoriesDemo", dependencies: ["BloomSocial"])]
)
PACKAGE
(cd "$dir" && "$bloom" build web --renderer dom --view "StoriesDemo/App")
node "$root/ui/checks/stories-turn.mjs" "$dir/.bloom/dist/web" "$work/shots/stories" || fail=1
exit $fail
