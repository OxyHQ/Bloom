# ADR 0019: A colour that comes as data

- **Status:** accepted 2026-12-14 by the owner (one Bloom mechanism for a person's colours, adjusted to the theme and to contrast, on the
  web, Android and iOS, with tests); proposed the same day for Inbosh's port as `Color.data`, decided as the existing `.seed` once measured.
- **Builds on:** [ADR 0015](0015-one-surface-one-glass.md) (one surface), the theme's colour roles (`compiler/spec/language.json`, `colors`),
  `IllustrationColor` (a drawing's colour bound to a role and a strength).

## Why

Some colours are the person's, not the app's: a mail label's colour (Inbosh: ten swatches, `#4285f4` to `#607d8b`, picked in Settings and
stored with the label), a calendar's, a project board's column, a chat folder's. The Expo apps painted them as they came (`fill={label.color}`
on the label's glyph and chip). In Bloom `.foregroundStyle` and `.tint` take the theme's roles and tones only, and the rule is no
literal colour in an app. So the port either drops the person's colour (a parity loss) or reaches for a literal (which breaks in the dark
theme and fails contrast: `#fbbc04` on white is 1.6:1).

## Decision

**The person's colour is the view's seed.** Measuring the proposal against the theme engine showed Bloom already has the one mechanism it
asked for: `.seed(_:)` on any view draws that view, and what is inside it, from Bloom's colour engine solved for that seed in the theme in
front (the DOM's `ColorScope`, Kotlin's `ColorScope(seed = …)`, SwiftUI's from the same engine written in Bloom, `runtime/theme-engine`). Its
`.primary` keeps the seed's hue and takes the tone the mode needs; `seedColor(_:)` turns the text that came as data (`#rrggbb`, `#rgb`,
either without `#`) into a seed, and none for anything else, so a value nobody checked never reaches the theme. A second type
(`Color.data`) beside it would be two ways to do one thing, so there is none:

```swift
Icon(.priceTag3).foregroundStyle(.primary).seed(seedColor(label.color))     // a label's glyph, the person's colour
Chip(label.name).seed(seedColor(label.color))                               // its chip: the role fill and ink of that colour
```

It is never a literal in source: a hex written in a view is still refused (B0510); `.seed` takes the value that came as data.

**The contrast it reaches is the theme's own accent's.** `runtime/web/src/__tests__/data-colour.test.ts` holds Inbosh's ten label
swatches (`#4285f4` to `#607d8b`) on the pages of three presets (blue, oxy, green), light and dark: the ink reaches 4.5:1 on the page and
3:1 (a glyph's, WCAG's non-text contrast) on its cards, which is what the theme's own `.primary` promises there (blue's is 4.4:1 and oxy's
3.7:1 on their dark cards), and stays within 15 degrees of the swatch's hue (30 for the two greys). A pale yellow darkens on white
(`#fbbc04` is 1.6:1 on white as it comes; drawn, `rgb(135 100 0)`, 4.7:1) and a navy lightens at night. The engine written in Bloom, which
Android and iOS draw from, is held to the same solver by its goldens (`runtime/theme-engine/test`), so the table holds there too.

**First frame.** On the web a seed other than the app's preset is solved once the engine's solver has loaded; a view waiting for its
colour is not drawn until it has it, never in a wrong one (`paint-engine/solve.ts`). A person's colours come with the data they belong to
(a label list), so the solver loads while that is read.

## What it is not

- Not a way to theme an app: an app's own colour is its preset (`.colorPreset`). A view's `.seed` is only for a value the person or the server
  chose.
- Not a picker: choosing a swatch stays the app's (Inbosh's Settings), drawn with the same `.seed` so the swatch is the colour it will be.

## Consumers

Inbosh's labels (the sidebar's glyph, the row's chips, the label editor). Then any app with a person's colours.
