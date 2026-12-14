# ADR 0019: A colour that comes as data

- **Status:** accepted 2026-12-14 by the owner; proposed the same day (Inbosh's port to Bloom; the owner's coordinator asked for it as a Bloom change of its own, not an app
  literal).
- **Builds on:** [ADR 0015](0015-one-surface-one-glass.md) (one surface), the theme's colour roles (`compiler/spec/language.json`, `colors`),
  `IllustrationColor` (a drawing's colour bound to a role and a strength).

## Why

Some colours are the person's, not the app's: a mail label's colour (Inbosh: ten swatches, `#4285f4` to `#607d8b`, picked in Settings and
stored with the label), a calendar's, a project board's column, a chat folder's. The Expo apps painted them as they came (`fill={label.color}`
on the label's glyph and chip). Bloom has no way to: `.foregroundStyle` and `.tint` take the theme's roles and tones only, and the rule is no
literal colour in an app. So the port either drops the person's colour (a parity loss) or reaches for a literal (which breaks in the dark
theme and fails contrast: `#fbbc04` on white is 1.6:1).

## Decision

**`Color.data(_ value: String)`, a colour the theme resolves.** Wherever a colour role is taken (`.foregroundStyle`, `.tint`, a `Chip`'s and
an `Icon`'s ink, a `Badge`'s fill), an app may give a colour that came as data: a `#RRGGBB` string, or a name of the colour presets
(`"blue"`, `"forestFire"`), as Gemies' agent colours already are. It is never a literal in source (B0510 keeps refusing a hex written in a
view): the compiler accepts `Color.data` only over a value that is not a constant.

**The runtime keeps its hue and fixes its contrast.** The value is read as a hue, a chroma and a lightness (OKLCH), and drawn with the hue
and chroma it has and the lightness the surface under it needs: the theme's `foreground` contrast target for an ink (4.5:1 for text, 3:1 for
a glyph), and the role's own lightness for a fill (`primarySubtle`'s for a subtle chip, `primary`'s for a solid one). In the light theme a pale
yellow darkens to an amber that reads; in the dark theme a navy lightens. Out of the sRGB gamut, chroma gives way first.

| Platform | How |
| --- | --- |
| DOM | one class per use, a custom property `--bl-data` set to the value, and the rule `oklch(from var(--bl-data) <L of the role> c h)` (CSS Color 5's relative colour, with a computed fallback for a browser without it) |
| Android | `Colors.data(value, role)`: the same OKLCH arithmetic in Kotlin, against `LocalColors` (remembered by value and theme) |
| iOS | `Color.data(_:role:)` the same, against the environment's colour scheme |

**Tests.** The arithmetic is one table of cases (the ten label swatches and the presets, light and dark, ink and fill) that the three
runtimes are held to, with the contrast each result reaches.

## What it is not

- Not a way to theme an app: an app's own colour is its preset (`.colorPreset`). `Color.data` is only for a value the person or the server
  chose.
- Not a picker: choosing a swatch stays the app's (Inbosh's Settings), drawn with the same `Color.data` so the swatch is the colour it will be.

## Consumers

Inbosh's labels (the sidebar's glyph, the row's chips, the label editor). Then any app with a person's colours.
