# ADR 0014: One glass, made from the references, nothing of the old one left

- **Status:** accepted 2026-12-10; revised the same day (the clear lens). The first cut was a frosted pane with a faint rim, built without
  looking at the references; the owner said it had "nothing to do" with them. On Chromium it was worse than frosted: its body was a layer
  inside the island, and Chromium reads a backdrop only up to the nearest stacking context, which the island was (`isolation: isolate`), so
  that layer read nothing and the glass showed only its tint. This revision is the references' glass, from their source (the
  [glass note](../glass-material.md) gives each one's algorithm and numbers, and the side-by-side comparison).
- **Builds on:** [the toolbar contract](../toolbar-contract.md) §7 (one size rule for islands), [the glass note](../glass-material.md).

## Why

Bloom's glass had grown two looks and many hands, and the owner sent the references that do it well: Kyant's Backdrop library and its
AndroidLiquidGlass catalog (Apache-2.0), Liquid Glass UI (liquidglass.onemorethink.dev, MIT), Apple's Liquid Glass and Kotlin's page on
hosting it from Compose Multiplatform. All three draw **clear glass that bends what is behind it**: a lens at the rim, little or no blur, a
thin bright rim lit from one side. None draws a frosted pane.

## Decision

**One glass, `glass(view, options)`, used by every glass thing; its look is the references' clear lens, its values the theme's tokens;
nothing moves at rest; no shadow.**

### The look

| Part | What it is (from the references' source) | Web |
| --- | --- | --- |
| Body | the island's own backdrop: made vivid (saturation × 1.5, Kyant's `vibrancy()`), blurred 1.5 px (his button's `blur(2 dp)`), then bent by the lens; a light tint over it (the surface's fill at 0.4, his bar's `#FAFAFA` / `#121212` at 0.4) | `:root .bl-glass[data-bl-lens]`: `backdrop-filter: var(--glass-lens-filter) var(--bl-lens)`, `background-color: color-mix(… var(--glass-clear) …)` |
| Lens | Kyant's AGSL lens: inside a band along the rim each pixel shows what lies further in along the rounded rect's normal, by `circleMap(1 − depth / band) · amount`, `circleMap(x) = 1 − √(1 − x²)`, the normal's corner widened to 1.5×. A control's band 12 px bending 24, a bar's (shorter side ≥ 56) 16 bending 32, never deeper than the corner. The bend is twice the band, so the very rim shows what lies past the band, folded: the edge magnifies and mirrors | an SVG displacement map per island size (`glass.ts`, `lensFor`), in `backdrop-filter` (Chromium) |
| Dispersion | the colours read a little apart along the bend: red 10 % further, blue 10 % nearer (Liquid Glass UI's three reads; Kyant's seven-tap variant weights the corners) | three `feDisplacementMap`s, one per channel, added back together |
| Rim | Kyant's highlight: a line `ceil(0.5 dp)` device px wide inside the outline, white × `|dot(normal, 45°)|` (full at the top-leading and bottom-trailing corners, 0.7 along the sides, none at the other two corners), added light | `.bl-glass::after`: a canvas picture as a nine-slice `border-image` per corner radius (`rimFor`), `mix-blend-mode: plus-lighter` |
| Frost | where the lens is not drawn (Safari and Firefox, which draw no SVG filter in a backdrop; a menu, a sheet, a dialog, whose content comes first; a modest device): the theme's frost under the surface's fill, the same rim | `:root .bl-glass`: `backdrop-filter: var(--glass-filter)` |
| Shadow | none (the owner's call): the glass is its body and its rim | `box-shadow: none` |
| Press | no light, no glare, no sweep (the owner's call): a glass button scales a little | the button's own `:active` |
| Sweep | none on a surface. Liquid Glass UI's Sweep is a page transition (`sweepPage`: a WebGL2 wave over a View Transition, 1.5–2.7 s), not a glass highlight; Bloom has not built it | — |

Tokens (`paint.ts`, per scheme): `--glass-lens-filter` (`saturate(1.5) blur(1.5px)`), `--glass-clear` (55 %: of a fill at 0.72, 0.4),
`--glass-filter` (the frost), `--glass-solid` (the opaque body), `--glass-presence` (a sheet's morph fades the glass in).

### The API

`glass(e, { refraction })` (`runtime/web/src/glass.ts`) makes a view glass, `glass(e, false)` takes it away. `refraction`: it bends. Who
calls it:

| Glass | Options |
| --- | --- |
| a `Button` with `.style(.glass)` or `.glassProminent`, a `ButtonGroup`, the bottom bar's capsule, `.glass()`, `.blur()`, a search's plate, a dialog's actions | refraction |
| a menu, a popover, a list box, a hover card, a date picker, a sheet, a dialog | — (frost: their content first) |

An island larger than 1024 × 240 frosts whatever it asked. The language keeps `.glass()`, `.style(.glass)`, `ButtonGroup` and `.blur()`.
The flat material (`.bl-material`: a solid, subtle or outline button, a switch's track, a field, a chip, a card) is no glass.

### Efficiency

- **Nothing runs at rest.** No glass asks for a frame or runs an animation once drawn (`glass-idle.test.ts`). Alia's light moves one lap on
  its appearance and when the person comes to it, then rests (`wakeOnInteraction`).
- **One backdrop an island,** on the island itself; the rim reads none; a group's buttons draw nothing.
- **Baked once, kept.** One shared ResizeObserver: an island's first size is drawn in the frame it appears (the observer reports it before
  paint), a later change once it has settled (120 ms). A lens map is one per size and corners, a rim one per corners (a nine-slice); both
  are kept in memory and in the page's storage (`bl-glass:1:*`, 48 at most), so a later visit bakes none.
- **Cheaper while scrolling.** While any scroll comes (`data-bl-scrolling`) the glass does not bend (the lens under every frame of a scroll
  cost a p95 of 33 ms against 17 without it on the Pixel 10 Pro); at rest it bends again.
- **Who gets less.** Less transparency, more contrast, forced colours: the opaque body, a hairline, no backdrop. A modest device (4 cores or
  fewer, 2 GB or less): no lens.

### Android

The one Kotlin modifier (`Modifier.glass(value, corner, refraction, island, over)`, `Material.kt`) draws Kyant's AGSL over the screen's
recorded backdrop. `GlassShaders.kt` keeps his licence header (and `NOTICE` credits him) because it carries his code verbatim, from
AndroidLiquidGlass's `internal/Shaders.kt` (commit e09a0cb): `RoundedRectSDF` (`radiusAt`, `sdRoundedRect`, `gradSdRoundedRect`), `circleMap`,
and the bodies of `RoundedRectRefractionShaderString`, `RoundedRectRefractionWithDispersionShaderString` and `DefaultHighlightShaderString`,
line for line. What Bloom changed, and why: his three `main`s are functions of one program (Bloom draws the lens, the face, the outline and
the highlight in one pass), named after his shaders, and the highlight takes its colour as a parameter (this program's `color`s are locals);
`content.eval` is `glassContent`, the same read kept inside the node's pixels (his layer is padded, Bloom's node is not); and where the glass is
not one rounded rectangle (a menu growing out of its trigger, a group of glasses), five marked lines read `sd` and the normal from Bloom's field
(`bloomFieldShape()`). The renderer (`GlassRenderer.kt`) sets his uniforms as his `lens` and `HighlightStyle.Default` set them: the rect's
`size`, `offset` (his `-padding`), per-corner `cornerRadii` clockwise from the top left capped at half the shorter side, `refractionHeight`,
`refractionAmount` negated, `depthEffect` 0, `chromaticAberration`, `angle` 45° and `falloff` 1. His highlight's stroke (`HighlightModifier`) is
drawn in the shader: `ceil(0.5 dp)` px either side of the outline, blurred as Android's `BlurMaskFilter` blurs it (σ = 0.57735 · 0.25 dp + 0.5),
clipped inside, his white at the paint's alpha 0.5 (a paint's alpha scales its shader's output, so his rim is half strength, not full), added.
The numbers: a control's bevel 12 dp bending 24 (his button), a bar's 16 bending 32 (his glass bottom bar), a 2 dp blur, vibrancy with his
saturation matrix (1.5, luma 0.213 / 0.715 / 0.072). Bloom's own: the outline is Bloom's continuous-corner field (what his layer is clipped
to), the bevel is kept no deeper than the corner, the vibrancy is applied after the lens (his comes before the blur; linear, so the same but
for clipping), every refracting glass disperses at rest (his button and bar do not; his tabs, slider and toggle thumbs do), and a menu widens
the band as it opens. No shadow, no press light, no sweep. While the screen scrolls it blurs half as much and does not bend. Not yet seen on a
device (AGSL compiles there).

### iOS

SwiftUI draws the system's Liquid Glass: `MaterialPaint` (`Material.swift`) is `.glassEffect(.regular…)` with a tint and `.interactive()`;
a group is one glass capsule (`ToolbarGroup`); islands that should melt into each other would use `GlassEffectContainer` and `glassEffectID`.
This is Kotlin's guidance and its sample's (KotlinConf's `lg-nav`: a native `TabView` and `NavigationStack`, no `glassEffect` call at all):
the system draws its glass; an imitation (AndroidLiquidGlass named) is "visually similar although not identical". Bloom adds no shadow; the
system's glass may draw its own.

## What was removed

The first cut's frost-as-the-look, its `::before` body, its conic-masked rim (`--glass-rim`, `--glass-rim-width`, `--glass-rim-light`), its
moving filter (`--glass-filter-moving`), its shadow (`--glass-shadow`), its island sweep (`.bl-glass-light`, `.bl-glass-sweep`, `sweep`,
`sweepIfGlass`, `SWEEP_MS`) and Android's shadow shader. Before it: the React kit's material rule, `bl-live`, `.bl-blur`, `--bl-backdrop`,
`--bl-own-backdrop` and every `--bloom-surface-*` variable. A test fails if any of those names comes back (`glass-material.test.ts`).

## Consequences

- Glass buttons, groups, the bottom bar and capsules are clear: what is behind them shows, bent at the rim. Legibility rests on the light
  tint and on the content's own colour; a backdrop's brightness is not measured (Kyant's adaptive-luminance demo reads it back, which the web
  cannot do cheaply).
- Menus, popovers, sheets and dialogs frost, and no glass casts a shadow.
- The lens is Chromium's; Safari and Firefox frost under the same rim.
