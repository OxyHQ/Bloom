---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Added
---

- The Kotlin runtime takes what Mention's native profile draws with:
  - `Image(source, alt, contentFit, onError)`. `alt` names the picture to accessibility, and an
    empty `alt` leaves it decorative. `onError` hears a load that failed, with its message; an
    HTTP failure reads "status code: 404", as Glide words it, so `classifyImageFailure` can read it.
  - `Text(…, tracking)` with an `object Tracking` from the spec's `scales.tracking`, in em of the
    text's size (React Native's `letterSpacing`), generated into `BloomTheme.generated.kt`.
  - `ProgressView(foreground:)`, which colours the arc.
  - `Pasteboard.general` on Android's `ClipboardManager`, through the externs of the standard
    library's `Pasteboard` module (`--std Pasteboard`), as Bloom's own `BloomPasteboard` module
    reads and writes it.
