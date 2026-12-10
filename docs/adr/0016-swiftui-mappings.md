# ADR 0016: How Bloom maps to SwiftUI

- **Status:** accepted 2026-12-10 (the owner approved investing in iOS now, in parallel with the one-Surface/one-Button phase of
  [ADR 0015](0015-one-surface-one-glass.md)).
- **Builds on:** [ADR 0003](0003-native-backends.md) (native backends), ADR 0015 (one Surface, one glass, one Button).

## Why

Gemies and Mention compile for Android and the web; on iOS the Swift backend stopped them before their Swift was written (38 and 93
diagnostics) and BloomUI's SwiftUI runtime drew about 40 of Bloom's 462 nodes. Each gap was closed at its root, in the compiler or the
runtime, never in the apps. This records the mappings that are not obvious, so the next node is written the same way.

## Decision

### The compiler

| Bloom | Swift |
| --- | --- |
| an options record of no declared struct passed to a call or a modifier (`AmbientField({ intensity: 1.0 })`) | `.with { o1 in o1.intensity = 1.0 }`: the parameter's `BloomOptions` struct built field by field (`Bloom/Options.swift`), so a field left out keeps its default and the order is the source's; a spread is `.with(base) { … }`; a record in a list passed as options (`.buttons([{ label, color }])`) is one too. A record anywhere else stays reported |
| a view inside such a record, a closure field that makes a view | `AnyView(…)` / a closure returning `AnyView` |
| `defineTokens({ scale: { name: value } })` | nested enums of static values: points (`Double`), `Tokens.IconSize(points:)` / `Tokens.AvatarSize(points:)` for those sizes, `BloomFraction` for `"55%"`, `BloomColor` for a colour |
| a BloomUI token set the program does not declare (`IconSize`, `Font`) | `Tokens.IconSize` (`TOKEN_TYPES`, generated from the spec) |
| a stored function that makes a view (`icon: (Bool, IconSize) -> View`) | returns `any View`; a view a value holds or makes (`item.icon(selected, size)`, `footer(true)`) is drawn as `AnyView(…)`, and its receiver is never read as a modifier chain |
| `.when(condition) { v in v.background(.popover) }` | `.bloomWhen(condition) { v in v.bloomBackground(.popover) }`: a Bool, a breakpoint (`Viewport.shared.fits(1024)`), or a state of the view (`BloomWhen.dark`, `.hovered`, `.disabled`) |
| `.environment(key, value)` | SwiftUI's `.environment(\.key, value)`; a function-typed key is `@MainActor` |
| `.frame(width: "55%")` | `BloomFraction(0.55)`: a share of the room the parent offers (`FractionFrameLayout`) |
| `@State var player = VideoPlayer(url: url)` (a state made from a prop) | made in the view's `init`, after the props |
| a tuple field of a Codable or Equatable struct | its coding keys, `init(from:)`, `encode(to:)` (the tuple as a JSON array) and `==` written out |
| a route file below the module's folder (`app/embed/[id].bloom`) | `embed.[id].swift`: Swift wants a module's file names unique |
| a module whose every file is another platform's (`Shortcuts.web.bloom`) | no target |
| Bloom's `Animation`, `Keyframe`, `KeyframeTrack` | `BloomAnimation`, `BloomKeyframe`, `BloomKeyframeTrack` (`Renames.swift`: SwiftUI has its own) |
| `String(localized:locale:)` | Bloom's catalogs (`Localization.swift`), never Foundation's bundle lookup |
| a static value Swift cannot prove `Sendable`, a module-level `let` whose inferred type is not | `nonisolated(unsafe)` (Bloom code runs on the main actor), unless the type is the main actor's |
| isolation | Bloom code runs on one thread, as on the web and Android: each app module's declarations are the main actor's by default (Swift 6.2's `defaultIsolation(MainActor.self)`) and a nonisolated async function runs on its caller's actor (`NonisolatedNonsendingByDefault`); a struct, an enum, their extensions, a module-level value and a free function that names no class, protocol or view of the program are `nonisolated` (any code may use them) |
| `actor` | a main-actor `final class`: its serialised, reentrant methods on one thread, so nothing crosses an actor boundary Swift would check |
| an `EnvironmentKey` default the program makes (`DeckChannel()`) | made on the main actor (`bloomMainActorValue`); a function-typed key is `@MainActor` |
| `push`, `replace`, `dismiss` | callable from any of the program's code (they assert the main actor) |

### The runtime

- **A node is a value with methods.** Its own modifiers (the spec's `OWN_MODIFIERS`) return `Self`, so they chain in any order before the
  universal ones (`bloomX` View extensions). Where an own modifier shares a universal name (`Dialog`'s `padding`), the node has a `bloomX`
  method returning `Self`.
- **A length a number stands in for is a struct.** `Tokens.IconSize` and `Tokens.AvatarSize` hold the token's text and its points, so
  `.md`, `"md"`, `"22"` and an app's `defineTokens` size are each one (`"22"` was read as the first token before).
- **Generated files import SwiftUI declaration by declaration.** A bare `Map`, `Grid`, `LinearGradient`, `Text`, `Image` in an app's Swift
  is BloomUI's; inside BloomUI, SwiftUI's is written `SwiftUI.X`. `EdgeInsets` and `Namespace` are imported when the file uses them.
- **Surfaces** are ADR 0015's: solid (the theme colour), glass (`glassEffect` on iOS 26, BloomUI's fallback below it, `.glass(.overlay)` for
  panels) and the one scrim; no shadow (`no_shadows.rs`), the one exception a text's own `.textShadow` over a picture, as on Android.
- **Buttons** are Bloom's `Button` (compact 28 with a 44 target, regular 44 under touch, large 52; pill, circle, squircle as the
  continuous corner, rounded); a chip, a segment, a group's member, a follow or social button is a Button configuration, never a
  hand-made pressable. `.selected` on a plain or glass Button is the theme's `.wash`.
- **Alia's light** (`.aliaLight`) is the same tables as Kotlin's and the DOM's (`alia_light_tables_match` reads all three), drawn on a
  Canvas as rings of the spectrum's conic gradient at the falloff's strengths; it travels one lap on appearing and on a touch, then rests.
- **The agent presets' frames** (`<preset>.still.bav`, `.loops.bav`) are packed into an app that draws an `AgentAvatar`, as on Android.
- **A full-width child widens the stacks around it** (`.frame(width: .full)`), as in SwiftUI and Compose: a stack offered endless
  room reports endless room when a child would take it, so a leading column holding a full-width button spans its parent; a Button's
  `.frame(width: .full)` spans with its fill (`.fullWidth()`).
- **The `.native` targets' Swift** (`ios/*.swift` beside an `extern native` module) is copied into each Swift module that imports the
  target: its functions are that module's, as the Kotlin's are the package's.
- **A kept video** (`VideoPlayer.keepAlive(true)`) is the pools' contract without a pool: one AVPlayer per player, shared by its
  views, never paused by another player starting or by a view that disappears, told `onSuperseded` when another starts with sound.
- **Back** is the system's swipe, whatever the screen's back button: a pushed screen follows it, `.onBack` runs when it is let go,
  the root has none; every way a screen leaves writes the router, which answers its `present(route)` with `none` (`settle`).
- **Not drawn here, accepted so a chain compiles:** a fine pointer's states (`.cursor`, `.hoverForeground`), a wide window's layout
  (`.panelGap`, a chat shell's rail and page width) and a document's head; each says so where it is declared.

## Consequences

- Gemies and Mention are built for iOS from the same sources as Android and the web; `ios-apps.yml` builds and launches each, and an
  app's step is required once it builds: Gemies' is (2026-12-10); Mention's still reports.
- A new node is written once in Swift, its API read from its call sites in the generated Swift and its look ported from Kotlin.
- The options records are typed by the runtime's struct, not by the program: a field the struct does not have fails in Swift's compile
  rather than in Bloom's checker.
