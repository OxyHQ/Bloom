# ADR 0014: One glass, made from the references, nothing of the old one left

- **Status:** accepted 2026-12-10; revised twice the same day. The first cut was a frosted pane with a faint rim, built without looking at
  the references; the owner said it had "nothing to do" with them. The second was the references' clear lens re-derived for CSS (Kyant's
  lens as an SVG displacement map in `backdrop-filter`, Kyant's rim as a nine-slice); the owner said it was "terrible, nothing like"
  Liquid Glass UI's button and asked for its code to be copied properly. This revision does that on the web: the glass that bends is Liquid
  Glass UI's renderer and its button's numbers, copied from its source (the [glass note](../glass-material.md) gives the side-by-side and
  the cost).
- **Builds on:** [the toolbar contract](../toolbar-contract.md) §7 (one size rule for islands), [the glass note](../glass-material.md).

## Why

Bloom's glass had grown two looks and many hands, and the owner sent the references that do it well: Kyant's Backdrop library and its
AndroidLiquidGlass catalog (Apache-2.0), Liquid Glass UI (liquidglass.onemorethink.dev, MIT), Apple's Liquid Glass and Kotlin's page on
hosting it from Compose Multiplatform. All of them draw **clear glass that bends what is behind it**. On the web the owner chose one of
them to be copied, not approximated: Liquid Glass UI's button (`/docs/button`).

## Decision

**One glass, `glass(view, options)`, used by every glass thing. On the web the glass that bends is Liquid Glass UI's, drawn by its own
renderer with its button's numbers; nothing moves at rest; no shadow.**

### The look (web)

The glass that bends (`glass(e, { refraction: true })`: a glass button, a group, the bottom bar's capsule, `.glass()`, `.blur()`, a search's
plate, a dialog's actions) is drawn by `glass-engine.ts`, Liquid Glass UI's `engine.ts`: one shared WebGL2 context draws each island and
copies the frame into a canvas inside the island, under its content (`.bl-glass-canvas`). Its fragment shader is theirs, unchanged. The
numbers are their `GlassLayer`'s at rest (`glass-layer.tsx`, `material="clear"` or `"tinted"`), in design units of a 120-unit-high glass:

| Part | Their value | Where |
| --- | --- | --- |
| Bevel (the height field that shades and bends) | `0.42 × 120` units; on square corners no deeper than `1.2 × radius` | `glass.ts` lens |
| Bend at the rim | `refract` 44 units × `edge^1.6` inside `bevel × 0.35`, along the shape's gradient, inward | shader `bent()` |
| Colour split | `dispersion` 0.12 (× 0.35 in the shader) | shader |
| Blur of what shows through | mip 0.35 in the middle, 2.2 at the rim, shifted by the screen's density | shader `uBlurCenter/Edge/Shift` |
| Tint (clear) | white on a light page, black on a dark one, covering 0.6 (`--glass-tint` names another colour, `--glass-cover` another cover; their clear demos pass 0) | `glass.ts` |
| Tinted (`glassProminent`) | the button's own fill, thinning 0.2 towards the rim | shader |
| Light | top reflection 0.3 (+0.02), inner shading 0.1 with its dark ring, rim line 0.55 lit from the sides, fresnel 0.02, warm caustic 0.08 | shader uniforms |
| Mirror | what the rim faces of the page around it (`MIRROR`), clear glass only | `drawAround` |
| What is behind | their `dom-snapshot.ts` (`glass-snapshot.ts`) paints the page into a canvas: WebGL cannot read the page | see Efficiency |

Left out by the owner's decisions: their drop shadow, the light of a press and the pointer's light, the rim leaning to the cursor, the
hover swell, the pull and the melting of buttons into one another, any sweep. A press only scales a glass button a little (its `:active`).
Nothing on the glass moves by itself, so the renderer has no spring to step.

Panels (a menu, a popover, a list box, a hover card, a date picker, a sheet, a dialog: `glass(e)` without `refraction`) keep the frost
(`--glass-filter`) under the surface's fill and Kyant's rim (a nine-slice of added light lit at 45°, `rimFor`). The glass that bends wears
that look too until its first frame is drawn (`data-bl-glass-ready` then drops it).

Tokens (`paint.ts`, per scheme): `--glass-filter` (the frost), `--glass-solid` (the opaque body), `--glass-presence` (a sheet's morph fades
the glass in). `--glass-lens-filter` and `--glass-clear` are gone with the SVG lens.

### The API

`glass(e, { refraction })` (`runtime/web/src/glass.ts`) makes a view glass, `glass(e, false)` takes it away. `refraction`: it bends. Who
calls it:

| Glass | Options |
| --- | --- |
| a `Button` with `.style(.glass)` or `.glassProminent`, a `ButtonGroup`, the bottom bar's capsule, `.glass()`, `.blur()`, a search's plate, a dialog's actions | refraction |
| a menu, a popover, a list box, a hover card, a date picker, a sheet, a dialog | — (frost: their content first) |

The language keeps `.glass()`, `.style(.glass)`, `ButtonGroup` and `.blur()`. The flat material (`.bl-material`: a solid, subtle or outline
button, a switch's track, a field, a chip, a card) is no glass.

### Efficiency (web)

- **Nothing runs at rest.** The renderer draws when something changed (a size, a colour, the theme, the page under the glass, a scroll)
  and asks for no frame otherwise (`glass-idle.test.ts`, `glass-renderer.test.ts`). Alia's light moves one lap on its appearance and when
  the person comes to it, then rests (`wakeOnInteraction`).
- **One WebGL2 context** for every island; a frame that would come out as the one on the canvas is not drawn; off-screen islands are not
  drawn; only the body's box of the canvas is shaded (theirs).
- **The picture of the page** is the most a frame of glass costs (5–30 ms on the Pixel 10 Pro), so it is taken as theirs is: once, when the
  glass first draws, when it moves or resizes, when the theme changes, when the page under it changes (a mutation observer, once the page
  has rested 120 ms), never on a frame of its own, never during a scroll, and one picture a frame page-wide. Glass that stands together (all
  the glass inside one element pinned to the window: a toolbar) shares one picture.
- **Fixed glass over a page that scrolls.** Bloom's chrome stands still while the page scrolls under it, which their engine meets by taking a
  picture every 120 ms. Bloom keeps 384 px of room above and below each picture and, while the page scrolls, reads it shifted by how far
  the scrollers under the glass have carried the page (what is pinned to the window is a picture of its own and stays put); the shifted
  picture is pixel for pixel the one taken at rest. Past that room the glass shows the page's colour under its tint until the scroll has
  ended, then takes a picture. Glass that rides with the page reads the one it has: nothing is drawn.
- **Who gets less.** Less transparency, more contrast, forced colours, or no WebGL2: the opaque body (`--glass-solid`) and a hairline, no
  backdrop. A modest device (4 cores or fewer, 2 GB or less): the frost and rim.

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

The second cut's SVG lens on the web (`lensFor`, `lensMap`, `--bl-lens`, `data-bl-lens`, its tokens `--glass-lens-filter` and
`--glass-clear`) and its switch for scrolling (`data-bl-scrolling`). The first cut's frost-as-the-look, its `::before` body, its conic-masked rim (`--glass-rim`, `--glass-rim-width`, `--glass-rim-light`), its
moving filter (`--glass-filter-moving`), its shadow (`--glass-shadow`), its island sweep (`.bl-glass-light`, `.bl-glass-sweep`, `sweep`,
`sweepIfGlass`, `SWEEP_MS`) and Android's shadow shader. Before it: the React kit's material rule, `bl-live`, `.bl-blur`, `--bl-backdrop`,
`--bl-own-backdrop` and every `--bloom-surface-*` variable. A test fails if any of those names comes back (`glass-material.test.ts`).

## Consequences

- On the web, glass buttons, groups, the bottom bar and capsules are Liquid Glass UI's glass: their tint over what is behind, sharp in the
  middle, bent and blurred at the rim, lit, the surroundings mirrored on the rim. Over a dark page the clear glass is dark (their black tint).
- What the glass shows of the page is Bloom's own picture of it: cross-origin images without CORS, shadows, filters other than blur and
  `::before`/`::after` are not in it (their snapshot's limits). During a long scroll the glass shows the page's colour past its picture's
  room until the scroll ends.
- Menus, popovers, sheets and dialogs frost, and no glass casts a shadow.
- Safari and Firefox draw the same glass (WebGL2); without WebGL2 the glass is solid.
