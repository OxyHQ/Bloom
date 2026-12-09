---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- Android draws what Mention's app asks for: `MeterRing` and `ProgressRing` (the share as an arc of a circle, `.size`, `.thickness`, `.tint`, `.trackTint`, `.backdrop`, `.valueText`, `.decorative`), a bottom toolbar's `placement: "inline"` (in the flow, as `inset`), `TextEditor`'s `.focused($on)`, `.font` and `.weight`, a `Spacer()` outside a stack (a ZStack's layer), and fourteen more glyphs (`calendarEvent`, `fileGif`, `emotionHappy`, `barChartHorizontal`, `listCheck3`, `draft`, `tv`, `box3`, `arrowLeftRight`, `cloud`, `wallet3`, `qrCode`, `shoppingCart`, `tools`, `fileList3`).
- The Kotlin backend compiles what it refused or wrote wrong: a `let` of texts mapped one per element and spread into `Text(..parts)` is that text's runs; `$draft.text` of a struct's `@State` writes the state's copy; a function's `-> View?` given to a view prop is the lambda that calls it; an app's length token where a `Double` is taken is its points, and its leading token a line height; a `Space` prop only a frame reads may be a fraction (`"55%"`); `enum X: String` with no raw values written has them; a class's private field one of its static functions names is reachable from it; `.keyboardTaps` on a scroll is Compose's own behaviour; a suggestion's handler is typed through `selectedAt`; an app that imports BloomUI's ChatComposer takes its names from that module, not the runtime's copy.
