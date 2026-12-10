# One glass material

Bloom draws every glass thing with one material per runtime: the bottom bar's capsule, a top toolbar's islands, a `ButtonGroup`'s island, a
glass button alone, `.glass()`, `.blur()`, a search's plate, the video player's controls, menus, popovers and sheets. This note is what the
references the owner pointed at actually do (read from their source, December 2026), what Bloom draws from them, how the two compare side by
side, and the budget it keeps. The decision is [ADR 0014](adr/0014-one-glass.md).

## What it is

Clear glass that bends what is behind it. One function makes every glass (`glass(e, options)`, `runtime/web/src/glass.ts`), one rule draws
it (`.bl-glass` in `nodes.css`), its values are the theme's tokens (`--glass-*`, `paint.ts`).

| | Web (DOM) | Android (Kotlin) | iOS (SwiftUI) |
| --- | --- | --- | --- |
| The material | the island's own `backdrop-filter`: `saturate(1.5) blur(1.5px)` then the lens (`--bl-lens`, an SVG displacement map per size, Chromium) under the surface's fill at 0.4; `::after` the rim (a nine-slice canvas picture, added light) | `Modifier.glass(value, corner, refraction, island, over)` (`Material.kt`): Kyant's AGSL verbatim (`GlassShaders.kt`: his SDF, `circleMap`, refraction, dispersion and highlight) over the screen's recorded backdrop, the same numbers | `MaterialPaint` (`Material.swift`): `.glassEffect(.regular…)`, the system's Liquid Glass on iOS 26+, an opaque theme colour before |
| A group | one island: the group is the glass, its Buttons draw none | `ButtonGroup` draws `glass` once, `ChromeButton` none in a group | `ToolbarGroup`: one `glassEffect` capsule |
| Panels (menu, sheet, dialog) | frost (`--glass-filter`) under the surface's fill, the same rim | the menu's material (`GlassRenderer`) | the system's |
| Fallbacks | Safari, Firefox, a modest device: frost and rim; less transparency, more contrast, forced colours: the opaque body (`--glass-solid`) and a hairline | below API 33 or a software canvas: the semantic body | reduced transparency or more contrast: `.identity` glass over the solid fill |
| Shadow | none | none | none of Bloom's |

## What each reference does

### Kyant's Backdrop and AndroidLiquidGlass

`github.com/Kyant0/AndroidLiquidGlass` (Apache-2.0, © 2025 Kyant): the `backdrop` module is the library the gitbook
(kyant.gitbook.io/backdrop) documents, `app/` its catalog. Android's `GlassShaders.kt` carries his AGSL (`internal/Shaders.kt`) verbatim
under his licence header (ADR 0014 lists what is his and what Bloom changed); the web's lens and rim port its formulas. `NOTICE` credits it.

- **The backdrop.** `rememberLayerBackdrop()` + `Modifier.layerBackdrop(backdrop)` record the content once into a `GraphicsLayer` (a display
  list, with the background drawn first so no pixel is transparent); every glass's `Modifier.drawBackdrop(backdrop, shape, effects, …)` draws
  that layer shifted under itself through a `RenderEffect` chain. Glass over glass reads an `exportedBackdrop` that leaves the host out.
  RenderEffect needs API 31, RuntimeShader 33.
- **The order** is colour filter ⇒ blur ⇒ lens (the API page says so in bold).
- **Vibrancy**: `colorControls(saturation = 1.5)`, a colour matrix with luma weights 0.213 / 0.715 / 0.072. `colorControls` also takes
  brightness and contrast; the adaptive-luminance demo measures the backdrop's luminance and moves both with it.
- **Blur**: `blur(radius)`, a RenderEffect blur, small: a button 2 dp, the tutorials' bars and sheet 4 dp, the catalog's tabs 8 dp.
- **The lens** (`RoundedRectRefractionShaderString`): for each pixel, the rounded rect's signed distance `sd` (per-corner radii,
  `sdRoundedRect`); deeper than `refractionHeight` the pixel is the backdrop unbent; inside that band
  `d = circleMap(1 − (−sd) / height) · amount` with `circleMap(x) = 1 − √(1 − x²)`, and the pixel reads the backdrop at `coord − d · n`, where
  `n` is the normalised gradient of a rounded rect whose corners are widened to `min(1.5 r, half the shorter side)` (`gradSdRoundedRect`, so
  the bend turns smoothly round a corner), plus `depthEffect · normalize(centre offset)` when asked. The amount is negated on the way in, so the
  read is inward. Its numbers: a button `lens(12 dp, 24 dp)`, the glass bottom bar tutorial `lens(16, 32)`, the catalog's tabs `lens(24, 24)`,
  the sheet `lens(24, 48, depthEffect)`. With the bend twice the band, the rim shows what lies past the band, folded back: the edge magnifies
  and mirrors, as Apple's does (the repo's `ios_inner_refraction.png` against `android_inner_refraction.png`).
- **Dispersion** (`…WithDispersionShaderString`): the same bend, seven reads from red to purple along it, spread by
  `(x · y) / (hx · hy)`: strongest at the corners, none on the axes.
- **The highlight** (`Highlight`, `DefaultHighlightShaderString`): an outline stroked `ceil(0.5 dp) · 2` px wide, centred on the edge and
  clipped inside (so `ceil(0.5 dp)` px show), blurred by a quarter dp, coloured white × `|dot(n, (cos 45°, sin 45°))|^falloff` (falloff 1)
  and added (`BlendMode.Plus`). The style's colour is white at 0.5; the shader is given it with its alpha set to 1, but the paint keeps the
  0.5 and a paint's alpha scales its shader's output: the rim is white × 0.5 × `|dot|`, brightest (0.5) at the top-left and bottom-right
  corners, 0.35 along the sides, nothing at the other two corners. The blur is a `BlurMaskFilter` (σ = 0.57735 · radius + 0.5).
- **Surface and tint** (`onDrawSurface`): the bar tutorials white at 0.5, the catalog's tabs `#FAFAFA` at 0.4 (`#121212` at 0.4 in the dark),
  a "surface button" white at 0.3, a tinted button the tint as `BlendMode.Hue` then at 0.75. "You must balance between beauty and readability."
- **Shadow**: `Shadow(24 dp, 4 dp down, black 10 %)` by default, an optional inner shadow.
- **Interaction**: a press scales the button up by 4 dp of its height (the tabs 16 dp of their width) and stretches it towards a drag
  (`tanh`), with a light under the finger (`InteractiveHighlight`).
- **Cost**: a `RuntimeShaderCache` per shader; the lens trims the blur's padding; the layer is re-recorded only when the content changes.

### Liquid Glass UI

`github.com/bilalgursen/liquid-glass` (MIT, © 2026 Bilal Abdullah Gürşen), the site's source: `src/components/liquid-glass/engine.ts`
(its GLSL), `glass-layer.tsx` (each glass's numbers), `glass-sweep.ts`.

- **The backdrop.** WebGL2, one context for every surface; WebGL cannot read the page, so `dom-snapshot.ts` repaints the DOM into a canvas
  itself (blind to cross-origin images, shadows, filters). The picture is taken again when the glass moves over the page, at most every
  120 ms otherwise, never during a scroll it rides along (it re-takes it when the scroll ends); it is read through mip levels.
- **The shape**: a rounded box's signed distance with a radius per corner, smooth-min unions for droplets and glass that melts together.
- **The lens** (clear glass, `bendMode: 'edge'`, the default): in design units of a 120-high glass, a bevel of 0.42 × the height, the bend
  inside `bevel × 0.35` (about 15 % of the height), pulled `refract = 44` units (37 % of the height) × `edge^1.6` along the shape's gradient,
  inward; no magnification. Its `bezel` mode (from Glisse, MIT) pulls `bend · (1 − √((2 − x) x))`: Kyant's circle profile again.
- **Dispersion**: `bent()` reads red at `bend × (1 + split)`, green at `bend`, blue at `bend × (1 − split)`, `split = 0.12 × 0.35`.
- **Blur**: almost none in the middle (mip 0.35), more at the rim (mip 2.2); a frosted variant exists for cards.
- **Tint**: the glass's `tint` covers it with white (black on a dark page), 0.6 by default; the clear demos pass 0.
- **Light**: a rim line about 1.1 device px wide at 0.55, lit from the sides ("studio") and leaning towards the cursor; a faint fresnel
  (0.02), inner shading (0.1), a top reflection (0.3), the surroundings mirrored on the rim; a drop shadow (0.12).
- **Interaction**: springs (a swell under the pointer), a light where a press lands.
- **Cost**: the render loop runs only while a spring moves; off-screen glass is skipped; large frost is computed at 1/4 to 1/16 size.
- **Sweep** (`/docs/sweep`): not a glass highlight. `sweepPage` is a page transition: the page leans in while work runs, then a coloured wave
  crosses the screen bending and blurring the page, drawn with WebGL2 over a View Transition, 1.5–2.7 s, nothing under reduced motion.

### Kotlin's "Liquid Glass in a Compose Multiplatform app"

kotlinlang.org/docs/multiplatform/ios-liquid-glass.html and its sample, the KotlinConf app's `lg-nav` branch (Apache-2.0). Liquid Glass is
the system's: a native `TabView` with a `NavigationStack` per tab (`.tabBarMinimizeBehavior(.automatic)`), Compose screens hosted inside; the
sample calls no `glassEffect` at all. Imitating it in Compose with AndroidLiquidGlass is "visually similar although not identical".

## What Bloom draws from them

| | Bloom | From |
| --- | --- | --- |
| Backdrop | the browser's own: `backdrop-filter` on the island itself (nothing re-captured, nothing rasterised by Bloom). Android: the screen recorded once into a shared layer, Kyant's way | Kyant (Android); the web's own compositor |
| Order | `saturate(1.5) blur(1.5px)` then the lens | Kyant: colour filter ⇒ blur ⇒ lens; vibrancy 1.5; a 2 dp blur radius is a deviation of about 1.5 |
| Lens | Kyant's formula, ported from AGSL to a displacement map (`lensMap`): band 12 px and bend 24 for a control, 16 and 32 for a bar (shorter side ≥ 56), never deeper than the corner; Android his AGSL itself (`refraction`, `refractionWithDispersion`), the same numbers | Kyant's button and glass bottom bar |
| Dispersion | web: red × 1.1, blue × 0.9 of the bend (three displacement maps, one per channel). Android: Kyant's seven reads, corner-weighted | Liquid Glass UI's three reads (web); Kyant (Android) |
| Rim | Kyant's highlight: `ceil(0.5 dp)` px inside the outline, white × `|dot(n, 45°)|` with his widened corner normal, added. Android: his `DefaultHighlightShaderString` verbatim, his stroke and mask blur drawn in the shader, at his paint's alpha 0.5. Web: a canvas picture per corner radius at the device's pixels, drawn as a nine-slice | Kyant |
| Tint | the surface's fill at 0.4 (`--glass-clear` 55 % of a 0.72 fill); a prominent glass button its colour at 0.78 | Kyant's tabs (0.4) and tinted button (0.75) |
| Panels | menus, sheets, dialogs frost under the same rim: their content comes first | Liquid Glass UI's frosted cards |
| Shadow, press light, sweep | none: the owner's calls. The page sweep is not built | — |
| Rest, caching | nothing runs at rest; maps and rims baked once and kept (memory and storage); no lens while scrolling | Liquid Glass UI (loop only while moving, no picture during a scroll) |
| iOS | the system's glass | Kotlin's page and sample |

On the web the lens is an SVG filter in `backdrop-filter`, which only Chromium draws: one `<filter>` per island size (`feImage` of the map,
three `feDisplacementMap` + `feColorMatrix` for the channels, two `feComposite` to add them). Safari and Firefox frost under the same rim.

## Side by side

On the owner's Pixel 10 Pro (Chrome, 412 × 900 at 2.625), the same busy background under each (bands of colour with white numbers, a line
of black text on white, black and white stripes, a photo from the feed), at the same size:

- **Liquid Glass UI**'s clear Play button (133 × 64, its docs page, tint 0, dark page): the middle clear, barely softened; the line of text
  under its lower rim flipped and squeezed into the rim; the `w` and `v` near its ends bent outward; the colour boundary at its top bent
  along the rim; a thin bright rim, brighter at the ends; a soft shadow under it.
- **Bloom** (a 133 × 64 capsule, a 44 circle and the 316 × 62 bar, Mention's dark theme): the same middle, the same flipped and squeezed text
  at the lower rim, the same bent letters at the ends and bent boundary at the top, a faint colour fringe where the bend is steepest, a thin
  bright rim at the top-left and bottom-right. Over the photo the bar bends the picture's edges into its rim and shows the middle clear.
  Mention's real bottom bar does the same over the feed (a headline under its top rim flipped into it, the middle clear).
- **Differences**: Bloom tints with the theme's surface at 0.4 (Mention's purple), the demo with nothing; Liquid Glass UI's rim is lit from
  the sides and mirrors the surroundings, Bloom's is Kyant's 45° light; its blur grows towards the rim, Bloom's is uniform; it casts a shadow,
  Bloom none.
- **The glass before this one**, on the same phone: no bend, no frost, only its tint and a hairline (its body was a layer inside the island,
  which read nothing on Chromium).

## The budget

- **At rest, nothing runs.** No glass schedules an animation frame or runs an animation once drawn, and no rule of the material animates
  forever (`runtime/web/src/__tests__/glass-idle.test.ts`); on Mention Home no infinite animation runs once Alia's light has done its lap.
  What else moved at rest now rests too: the Ask Alia launcher (Gemies' SDK) reads one round of suggestions when it appears, when the
  pointer comes over it and when its sheet closes, then 0; Gemies' ambient field (`bl-ambient-blob`, `AmbientField.kt`) drifts 4.4 s after it
  appears and after a touch on its screen, then 0.
- **Baking.** Measured on the Pixel 10 Pro in Chrome: a lens map 8–20 ms (49 ms the very first, before the code is warm), a rim picture 7–20
  ms. Mention Home's five islands (three sizes) bake once on a first visit; a later visit reads them from storage (0.1 ms each).
- **Scrolling**, Mention Home at 412 px, 3 s down and up: 17.3 / 17.3 / 17.4 ms a frame on average, p95 16.8–16.9 ms, 7–8 frames over 20
  ms, with the glass not bending while it moves. Kept bending while scrolling: 18.7 / 18.2 ms, p95 33 ms, 14–18 frames over 20 ms. Frosting
  (24 px) instead: 17.9 / 17.7 ms, p95 25 ms. No backdrop at all: 17.9 / 17.6 ms, p95 25 / 23 ms.
- **One backdrop per island.** A group's Buttons draw no layers; the rim reads none.

How it is measured (the owner's Pixel, Chrome, CDP): `requestAnimationFrame` intervals over a programmatic scroll (average, p95, frames over
20 ms); at rest the running infinite animations (`document.getAnimations()`); the bake with `performance.now()` around the map and rim
functions.

**Alia's light** travels one lap (4.4 s, `GLASS_AWAKE_MS`) when it comes into view and when the person comes to it (a pointer over it, a
press, the focus), then keeps its place and draws no frame (`wakeOnInteraction`); Android the same (`AwakeMillis`, `AliaLight.kt`).

## Not chosen

| What | Value | Cost |
| --- | --- | --- |
| Page sweep (Liquid Glass UI's `sweepPage`) | a sign-in or a payment as one wave | WebGL2 + a picture of the page + View Transitions, 1.5–2.7 s; a separate piece, not the material |
| A WebGL glass on the web (Liquid Glass UI's engine) | its rim lighting, mirrored surroundings, Safari and Firefox | Bloom would rasterise the page itself and re-take it as it changes |
| Measuring the backdrop's brightness (Kyant's adaptive luminance) | the tint flips over dark or light content | reading the backdrop back, which the web cannot do cheaply |
| Shared-lens tab selection, gooey popups, droplet search | delight | per-frame while moving |
