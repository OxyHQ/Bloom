# One glass material

Bloom draws every glass thing with one material per runtime: the bottom bar's capsule, a top toolbar's islands, a `ButtonGroup`'s island, a
glass button alone, `.glass()`, `.blur()`, the video player's controls, menus and popovers. This note is what that material is, the budget it
keeps, and what was taken from the references the owner pointed at (December 2026).

## What it is

| | Web (DOM) | Android (Kotlin) | iOS (SwiftUI) |
| --- | --- | --- | --- |
| The material | `.bl-material` (the theme engine's rule, `inputs.json` `material`): `::before` frosts the backdrop through `--bloom-surface-filter` (blur, saturation, contrast, brightness, all light/dark aware from `surfaceOpticsVars`) under the fill `--bl-fill`; `::after` is the edge light (`--bloom-surface-highlight-filter`) masked to the rim | `Modifier.bloomGlass` → `bloomMaterial` / `bloomLens` (`Material.kt`, the Lens: a RuntimeShader over the screen's recorded backdrop) | `MaterialPaint` (`Material.swift`): `.glassEffect(.regular…)`, the system's Liquid Glass on iOS 26+, an opaque theme colour before |
| A glass surface | every `bl-surface` (glass button, group, `.glass()`, `.blur()`, panels) and the bottom bar (`bl-live`) frost **live** | every caller goes through `bloomGlass` | every caller goes through `MaterialPaint` |
| A group | one island: the group is the surface, its Buttons draw no layers (`nodes.css`) | `ButtonGroup` draws `bloomGlass` once, `ChromeButton` none in a group | `ToolbarGroup`: one `glassEffect` capsule, plain buttons in it |
| Fallbacks | reduced transparency, more contrast, forced colours: the solid fill (`--bloom-surface-solid`), no backdrop | below API 33 or a software canvas: the semantic body | reduced transparency or more contrast: `.identity` glass over the solid fill |

Until December 2026 the web had a second look: a glass surface in the flow was **baked** (its backdrop filtered into an opaque colour,
`--bl-own-backdrop`) while the bottom bar frosted live, so a glass button looked flat and opaque beside the bar. That presentation is gone;
only a flat material (a solid, subtle or outline button, a card) is still baked, since it is no glass.

## The budget

- **At rest, nothing runs.** No glass schedules an animation frame or runs an animation once drawn, and no rule of the material animates
  forever (`runtime/web/src/__tests__/glass-idle.test.ts`). The glass itself asks for nothing; on Mention Home the frames a static screen still asks for (7–13 a second) and its one endless animation are Alia's light (`bl-alia-light-rotor`, Ask Alia's launcher), which is not the material and is the owner's call.
- **One backdrop per island.** A group's Buttons draw no layers; a glass inside another glass reads the page, never its host.
- **GPU only.** The frost is the compositor's `backdrop-filter`; a press is `scale` on the button; nothing in the material changes layout.
- **Scrolling** re-filters what is under each island every frame (the browser's work, not Bloom's): the cost grows with the islands' area,
  not their count. Mention Home at 412 px on the Pixel 10 Pro, a 3 s scroll down and up, two runs each: with the glass buttons baked (1 live
  layer) 19.0 / 18.0 ms a frame on average, p95 33 / 25 ms, 23 / 15 frames over 20 ms; with every glass live (5 live layers) 18.6 / 17.7 ms,
  p95 33 / 25 ms, 19 / 9 frames over 20 ms: no measurable cost.

How it is measured on the web (the owner's Pixel, Chrome, CDP): `requestAnimationFrame` intervals over a programmatic scroll (average, p95,
frames over 20 ms), and at rest the frames the page asks for in 3 s and the running infinite animations (`document.getAnimations()`).

## What was taken from each reference

**Kyant's Backdrop / AndroidLiquidGlass** (Apache-2.0, © 2025 Kyant; no code copied: if any is, ship its licence and keep its headers).
The model Bloom's Android Lens already follows: the screen's content is recorded once into a shared layer (a display list) and every glass
draws that layer shifted under itself through an effect chain, rebuilt only when what it reads changes (size, density, state). Its order is
colour filter ⇒ blur ⇒ lens; its vibrancy is a saturation matrix with CSS `saturate()`'s luma weights (s = 1.5); its lens bends the
backdrop along the rounded rect's normal with a quarter-circle profile (height ≤ the smallest corner, amount ≤ the shorter side; a button 12/24
dp, a bar 24/24); its highlight is a 0.5 dp rim lit along the 45° diagonal; its shadow 24 dp at 10 %. Glass over glass reads an exported
backdrop that leaves the host's content out (reading its own crashes the render thread). RenderEffect needs API 31, RuntimeShader 33; below,
the surface colour alone.

**Kotlin's "Liquid Glass in a Compose Multiplatform app"** (JetBrains docs, the sample is Apache-2.0). On iOS the chrome should be SwiftUI's
own (a `TabView`, a `NavigationStack` per tab, Compose screens hosted inside) so iOS 26 draws its Liquid Glass; imitations are "visually
similar but not identical". Bloom's SwiftUI backend already does this: its material is `glassEffect`, its group one glass capsule. Where a
group's buttons are separate shapes that should melt into one, the native tool is `GlassEffectContainer` (and `glassEffectID` for
morphing); Bloom's groups are one capsule, so they need neither.

**Liquid Glass UI** (liquidglass.onemorethink.dev, MIT, © 2026 Bilal Abdullah Gürşen; bundles other MIT code with its own notices). A React
kit whose glass is WebGL2, not CSS: one shared context draws every surface, and since WebGL cannot read the page it repaints the DOM into a
canvas itself (blind to shadows, masks, pseudo-elements, filters, cross-origin images). Its lessons for Bloom are about cost: the loop runs
only while a spring moves, off-screen glass and identical frames are skipped, the page's picture is the expensive part and is never taken
during a scroll, frost is computed on a picture at 1/4 to 1/16 size. Bloom's web keeps `backdrop-filter` (the browser's own picture, no
rasteriser of its own, nothing to re-capture); the kit's dormant `refractionMap.ts` shows the cheap path to refraction on the web, a
displacement map baked once per size for `backdrop-filter: … url(#lens)` (Chromium only).

Its **Sweep** is not a glass highlight: it is a page transition (`sweepPage`), a coloured wave that crosses the screen bending and blurring
the page, drawn with WebGL2 on top of the View Transitions API (a picture of the page, a lens pass and a particle pass), started by code (an
action button's `sweep`, a slide to confirm), 1.5–2.7 s, nothing under reduced motion. It is listed under proposals below, not built.

## Proposals (waiting for the owner)

Each would be an option of the one material, never a second implementation. Costs are on the Pixel's web unless said.

| What | Value | Cost | Platforms |
| --- | --- | --- | --- |
| Lens refraction on the rim (Kyant's profile, a displacement map baked once per island size, `backdrop-filter: saturate blur url(#lens)`) | the glass bends what is behind its edge, as iOS 26 and the Android Lens do | one SVG filter per island size; Chromium only (Safari, Firefox keep the frost); extra filter work while scrolling | web (Chromium); Android has it in the Lens; iOS native |
| A 45° specular rim (Kyant's highlight) in place of today's vertical edge light | closer to Liquid Glass | none at rest (a mask on `::after`) | web, Android (Lens uniform), iOS native |
| Press light (a radial glow under the finger, 15 % white, plus-lighter, trigger only) | a press reads as light, as Liquid Glass UI's and Kyant's samples | one opacity/transform animation per press | web, Android (Lens uniform), iOS (`.interactive()` already) |
| Light sweep on a trigger (`.glassSweep(.onPress / .onAppear)`): a gradient band crossing the surface once (transform of one layer, `prefers-reduced-motion` off) | a reward moment (a send, a confirm); Alia's light already travels a pill's edge (`alia-light.ts`) and should be its base rather than a copy | one composited layer for ~600 ms per trigger | web, Android (Lens uniform), iOS (an overlay; no system equivalent) |
| Page sweep (Liquid Glass UI's `sweepPage`) | a theme change or a confirm as one wave | WebGL2 + a page picture + View Transitions; heavy | web only; not recommended under the energy budget |
| Lower quality while scrolling (the frost's blur halved or the baked fill while the page moves) | less GPU per scrolled frame | a root attribute at scroll start and end | web |
| Shared-lens tab selection, gooey popups, droplet search (Liquid Glass UI's components) | delight | WebGL, per-frame while moving | not recommended |
