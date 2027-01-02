# Changelog

## 1.3.3

### Fixed

- Android controls refresh their own lens immediately on changes to tint, shape or color scheme. Enabling Send while typing no longer requires touching the button to see its active color. Rebuild the native client to pick up the fix.

## 1.3.2

### Fixed

- Preview the parent menu during Android predictive Back from a scrollable submenu and keep the reader’s place when the gesture is cancelled.

## 1.3.1

### Changed

- Android lens controls draw a single 1dp outline. The renderer skips the outer shadow pass and the diffuse edge lighting. Rebuild the native client to pick up the change.

### Fixed

- Keep Android submenus inside the safe area and move the header with the rows. Long lists such as playback speeds can scroll in short windows. Rebuild the Android app to pick up this change.

## 1.3.0

### Changed

- The glass engine is its own Gradle project, free of React Native and Expo (`android-engine`,
  linked through `expo-module.config.json`'s `projects`): the renderer and its shaders and fields,
  the window backdrop and its lenses, the jelly, the springs, the press feedback and the four
  configuration records, as plain Kotlin. `android/` keeps the Expo adapter (the menu, the chrome,
  the surface nodes and their modules), which takes the JavaScript props as `…Props` records and
  hands the engine its own (`toEngine()`). Bloom's native runtime (Compose, ADR 0003) draws its
  material through the same engine. `sync-from-upstream.sh` makes the split itself
  (`split-engine.mjs`), and a fresh sync reproduces the tree. Nothing changes for an app: Mention's
  glass menu draws the same pixels before and after (hangar-test-36).

## 1.2.0

### Added

- `LensCover` (`covered`, `fill`): marks a screen as covered. A lens base inside a covered screen draws its lens in its own place against `fill`, as a base inside a scroll does, and the window overlay no longer draws it, so it sits under whatever covers the screen. A base keeps its own backdrop if it has one, and a screen nested inside a covered screen counts as covered too. Bloom 23.9.0 uses it for a covered stack scene and for the app under a modal.

## 1.1.1

### Fixed

- A still lets go of its buffer without waiting for the GPU. On Android 14 and later a still is one hardware buffer drawn with no surface (`HardwareBufferRenderer`); a still drawn through a surface waited on RenderThread for the GPU to go idle when it was let go, 7 to 20 ms as a menu closed.

### Changed

- A frame of an open menu marks only the menu's area: the menu is drawn into a node bounded by what it draws, and a frame of the menu alone records only that node. The page outside the menu is not drawn again, and the glass's blur and material run only where the menu is (they ran over the whole window's damage).
- A lens that starts to sample a region the page has not changed in for half a second shows a still of it once the region has settled (50 ms): a menu opening over a page that is still samples a still from its first frames, not the page for the whole of its opening.

## 1.1.0

### Fixed

- The glass draws no stroke outside its shape: the engine's key and fill strokes drew a line just outside the top and bottom edges, ending in a blob where the edge turns. The glass's edge is its rim and light, inside the shape (the `keyThreshold` uniform is gone).

## 1.0.0

First release. Bloom's native lens material for Android 13+: the overlay, refraction and motion that menus, selects and prominent controls use when the app's binary has this module (an Expo module; rebuild the app after installing it). `@oxy.so/bloom` 23 resolves it lazily as an optional peer and keeps its own material where it is absent; apps do not import it directly.

Parts come from expo-glass-custom-menu under the MIT licence, with Bloom's changes kept as patches; see `NOTICE`.
