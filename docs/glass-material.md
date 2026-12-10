# One glass material

Bloom draws every glass thing with one material per runtime: the bottom bar's capsule, a top toolbar's islands, a `ButtonGroup`'s island, a
glass button alone, `.glass()`, `.blur()`, a search's plate, the video player's controls, menus, popovers and sheets. This note is what the
references the owner pointed at actually do (read from their source, December 2026), what Bloom draws from them, how the two compare side by
side, and the budget it keeps. The decision is [ADR 0014](adr/0014-one-glass.md).

## What it is

Clear glass that bends what is behind it. One function makes every glass (`glass(e, options)`, `runtime/web/src/glass.ts`). On the web the
glass that bends is Liquid Glass UI's, drawn by its renderer (`glass-engine.ts`, their shader unchanged) into a canvas inside the island;
panels frost (`.bl-glass` in `nodes.css`, the theme's `--glass-*` tokens).

| | Web (DOM) | Android (Kotlin) | iOS (SwiftUI) |
| --- | --- | --- | --- |
| The material | Liquid Glass UI's WebGL2 glass (their engine and shader, their button's numbers) over a picture of the page their snapshot paints, in a canvas inside the island (`.bl-glass-canvas`); the CSS frost and Kyant's rim until its first frame | `Modifier.glass(value, corner, refraction, island, over)` (`Material.kt`): Kyant's AGSL verbatim (`GlassShaders.kt`: his SDF, `circleMap`, refraction, dispersion and highlight) over the screen's recorded backdrop, the same numbers | `MaterialPaint` (`Material.swift`): `.glassEffect(.regular…)`, the system's Liquid Glass on iOS 26+, an opaque theme colour before |
| A group | one island: the group is the glass, its Buttons draw none | `ButtonGroup` draws `glass` once, `ChromeButton` none in a group | `ToolbarGroup`: one `glassEffect` capsule |
| Panels (menu, sheet, dialog) | frost (`--glass-filter`) under the surface's fill, Kyant's rim (a nine-slice of added light) | the menu's material (`GlassRenderer`) | the system's |
| Fallbacks | a modest device: frost and rim; no WebGL2, less transparency, more contrast, forced colours: the opaque body (`--glass-solid`) and a hairline | below API 33 or a software canvas: the semantic body | reduced transparency or more contrast: `.identity` glass over the solid fill |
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

On the web, the glass that bends is Liquid Glass UI's, copied from its source, not re-derived:

| | Bloom (web) | From |
| --- | --- | --- |
| Renderer | `glass-engine.ts`: their `engine.ts`, one shared WebGL2 context, each frame copied into the island's own canvas; the fragment shader copied whole and unchanged (a diff against theirs shows it identical); the uniforms and their numbers as their `draw` sets them | Liquid Glass UI |
| Each glass's numbers | their `GlassLayer` at rest: bevel `0.42 × 120` units, `refract` 44, `dispersion` 0.12, blur mip 0.35 / 2.2, clear glass's tint 0.6 of white or black by the page's luminance, tinted glass the button's own fill thinning 0.2 at the rim, the canvas 8 px beside the glass and 10 above and below | Liquid Glass UI's `glass-layer.tsx` |
| What is behind | their `dom-snapshot.ts` (`glass-snapshot.ts`), with three changes: the types, a box whose content spills past it walked where its content lies (a `<body>` as tall as the window under a page that scrolls past it: their walk left the whole feed out), and what is pinned to the window painted into a picture of its own | Liquid Glass UI |
| When the picture is taken | as theirs: when the glass first draws, moves, resizes, the theme changes, the page under it changes; never during a scroll; one a frame. Bloom's: 384 px of room above and below, read shifted while the page scrolls under fixed glass; one picture for all the glass of one toolbar | Liquid Glass UI's `slack` and SETTLE |
| Left out | their drop shadow, the press light, the pointer's light, the cursor-leaning rim, the hover swell, the pull, cohesion: the owner's calls; nothing on the glass moves by itself. The page sweep is a navigation's transition, not the material (`docs/sweep-transition.md`) | — |
| Panels | menus, sheets, dialogs frost (`--glass-filter`) under Kyant's rim: their content comes first | Kyant (rim) |
| iOS | the system's glass | Kotlin's page and sample |

On Android the glass is still Kyant's lens in AGSL (`GlassShaders.kt`), with the numbers of the earlier web lens (another piece of work).

## Side by side

On the owner's Pixel 10 Pro (Chrome, CDP), Bloom's glass was placed on Liquid Glass UI's own `/docs/button` page, beside their buttons and
over the same background (their grid, their stage, their text), at 1440 × 900 (DPR 1) and 412 × 900 (DPR 2.625), each a clone of their
button's box (133 × 64 Play, 84 × 48 Save, 95 × 48 Delete, the black Clear) drawn by Bloom's renderer:

- **Play** (clear, their demo's tint 0, Bloom given `--glass-cover: 0`): the same glass to the eye at both sizes: the grid seen sharp
  through the middle, its lines bent and squeezed into the rim, the dark inner ring, the bright rim light at the sides, the top reflection.
  The one difference: their drop shadow under it, which Bloom does not draw.
- **Clear** (clear, tint 0.6, dark page): the same black glass, the same rim and ring. Theirs shows a blue light on its right rim (its
  neighbour Save mirrored); Bloom's mirrors its own neighbours.
- **Save, Delete** (tinted): the same coloured glass, the same bevel shading and side rim light; theirs with its shadow.
- **Not compared**: hover, press and pull (left out by the owner's calls; a Bloom press is its own small scale).

In Mention (dark theme, 412 px): the toolbar's circles and Ask Alia are black glass (their black tint on a dark page) whose rims mirror what
is near (the story's yellow, the feed's white cards); over a white card the card's text shows through, bent at the rim. The bottom bar shows
the feed sharp through its middle under the tint. While the feed scrolls 250 px the glass reads its picture shifted, the same to the pixel
as the picture taken once it rests; past 384 px it shows the page's colour under the tint until the scroll ends, then the page again.

## The budget

- **At rest, nothing runs.** No glass schedules an animation frame or runs an animation once drawn, and no rule of the material animates
  forever (`glass-idle.test.ts`; `glass-renderer.test.ts`: the renderer draws once, then asks for no frame; a scroll asks for one). On
  Mention Home with the renderer: 0 animation frames asked for in 2 s at rest, no infinite animation running.
- **Scrolling**, Mention Home at 412 px, 3000 px down in 3 s, the same session before and after: p95 25.0 / 25.0 / 25.1 ms a frame without
  the renderer (the CSS glass), 25.0 / 25.0 / 24.9 ms with it; frames over 20 ms 10–24 before, 11 after. The renderer spends 1.6–1.9 ms a
  frame (280–320 ms in the 3 s for Mention's five islands: reading the picture shifted, one upload and one draw each), and takes no picture.
  Taking pictures during the scroll (one a band at most every 150 ms) cost p95 25–33 ms and 300–430 ms in pictures: not done.
  Again on the deployed build, the page reloaded with WebGL2 withheld (the solid glass) and with the renderer, alternating, two scrolls each:
  p95 41.8 / 25.1 / 41.8 / 33.4 ms without, 41.5 / 33.3 / 33.4 / 25.1 ms with: the phone's own spread (it was busy and warm), no cost of
  the renderer above it. That run found the surroundings the rim mirrors pictured during a scroll when the bar folded (a resize): they now
  wait for the page to rest, as their engine's do (`AROUND_WAIT`).
- **A picture of the page** (`drawDom`, on the Pixel): 5–15 ms for a toolbar or the bar alone, 11–32 ms with the 384 px of room, 30–75 ms
  the first one, cold. Taken at rest, one a frame, a toolbar's glass sharing one.
- **One WebGL2 context** for every island; each island's canvas is its box plus 8 px beside and 10 px above and below, at the device's
  pixels up to 2×.

How it is measured (the owner's Pixel, Chrome, CDP): `requestAnimationFrame` intervals over a programmatic scroll (p95, frames over 20 ms);
at rest the animation frames asked for in 2 s and the running infinite animations (`document.getAnimations()`); the renderer's own time
with `performance.now()` around its frame and around each picture.

**Alia's light** travels one lap (4.4 s, `GLASS_AWAKE_MS`) when it comes into view and when the person comes to it (a pointer over it, a
press, the focus), then keeps its place and draws no frame (`wakeOnInteraction`); Android the same (`AwakeMillis`, `AliaLight.kt`).

## Not chosen

| What | Value | Cost |
| --- | --- | --- |
| A picture during a scroll (their engine's every 120 ms) | the glass right through a long scroll | 5–30 ms a picture on the Pixel: p95 25 → 33 ms |
| Their hover swell, press light and pull | their buttons' motion | the owner's calls: a press only scales |
| Measuring the backdrop's brightness (Kyant's adaptive luminance) | the tint flips over dark or light content | reading the backdrop back, which the web cannot do cheaply |
| Shared-lens tab selection, gooey popups, droplet search | delight | per-frame while moving |
