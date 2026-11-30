---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Keyed islands, fed off React's commit (ADR 0003, M1): a `BloomIsland` with an `islandKey`
  draws that key's one shared composition, and the `BloomIslands` TurboModule sets its data
  (`setProps(key, json)`) and theme (`setTheme(key, preset, scheme, colors)`) directly, whether
  or not a host is mounted yet. `colors` is the host's resolved theme as JSON (`useColorTokens()`,
  with the avatar tints and `backing`, the surface the island sits on), drawn over the preset's
  own colours; an unkeyed host takes it as `themeColors`. The composition lives in the host
  attached last and goes back to the one before when it leaves, so an island mounted early out
  of sight (at the root, before the data) is drawn at once by the screen that shows it, with its
  rows and scroll position kept. A keyed island's intents are the device event
  `BloomIslandEvent` (`{ key, name, payload }`). An island without a key is unchanged.
- The islands' material draws through bloom-lens's lens engine. When the app links
  `@oxy.so/bloom-lens`, `:bloom-islands` depends on its engine project
  (`:oxy.so-bloom-lens-engine`) instead of the engine's sources the native backend writes, so the
  engine is in the app once. A bloom-lens older than its engine project is an error that says to
  update it.
- A keyed island no host shows (its screen popped, or under the one pushed over it) is parked;
  past four parked, the longest parked gives up its composition and keeps its props, so a host
  attached later composes it again. A screen's island per key (`post:<id>`) no longer keeps every
  composition it drew.
- `BloomIslands.prepare(key, island)` composes a keyed island ahead of its host (a screen about
  to be pushed), in an invisible layer of the activity's window, so the host that attaches next
  draws it at once, laid out. At most two are prepared (the oldest is released), and one no host
  adopts within five seconds is released; its props stay. iOS has it as a no-op for now.
- A keyed island whose last host React Native destroys (its screen popped) releases its
  composition at once and keeps its props, as React Native frees a popped screen's views; a host
  only hidden (a screen under the one pushed over it) parks it as before.
