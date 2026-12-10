# ADR 0014: One glass, made from the references, nothing of the old one left

- **Status:** accepted 2026-12-10. Built on the web (the DOM runtime). Android: the material is already one modifier; its rework to this
  design (the rim, the lens's parameters, the sweep, the cache inside it) is the Android runtime owner's next step, with this ADR as its spec.
  iOS: the mapping below holds today.
- **Builds on:** [the toolbar contract](../toolbar-contract.md) §7 (one size rule for islands), [the glass note](../glass-material.md)
  (what was taken from each reference, measurements).

## Why

Bloom's glass had grown two looks and many hands. On the web a glass button was "baked" (its backdrop filtered into an opaque colour) while the
bottom bar frosted live; flat controls borrowed the glass's filter to fake a backdrop; the rim was a second backdrop filter masked to the top and
bottom edges, which read as hairlines stuck to those edges; Alia's light turned forever. The owner sent the references that do it well: Kyant's
Backdrop and AndroidLiquidGlass (Apache-2.0), Liquid Glass UI (liquidglass.onemorethink.dev, MIT), Apple's Liquid Glass and Kotlin's page on
hosting it from Compose Multiplatform. This ADR is the system built from them, and a clean cut: no alias, no shim, no old token.

## Decision

**One glass, `glass(view, options)`, used by every glass thing; its look is the theme's tokens; nothing moves at rest.**

### The look

| Part | What it is (from the references) | Web |
| --- | --- | --- |
| Body | what is behind it frosted: a 24 px blur, then vibrancy (saturation, contrast, brightness: Kyant's colour filter ⇒ blur order), under the surface's tint | `.bl-glass::before`, `backdrop-filter: var(--glass-filter) var(--bl-lens,)`, `background-color: var(--glass-tint, var(--bl-fill))` |
| Rim | a 1 px specular line that follows the shape, lit from the top left: full there, 60 % opposite, faint between (Kyant's highlight `|dot(normal, 45°)|`, Apple's rim); added light, no backdrop of its own | `.bl-glass::after`: a white border at `--glass-rim`, masked by `--glass-rim-light` (a conic gradient), `mix-blend-mode: plus-lighter` |
| Refraction | the rim bends what is behind it: Kyant's quarter-circle bevel `(1 - √(1 - t²)) · amount` along the rounded rect's normal (bevel ≤ 12 px or the corner, bend ≤ 10 px) | Chromium: a displacement map baked once per island size (`--bl-lens`, an SVG filter in the body's backdrop filter); Safari and Firefox: the frost alone |
| Shadow | soft, outside only (Kyant's: 24 blur, 4 down, 10 %; 28 % in the dark) | `box-shadow: var(--glass-shadow)` on the island |
| Light under the finger | while pressed only: a soft white disc under the pointer (Liquid Glass UI's press light, Kyant's glow) | `.bl-glass-glow`, a transform and an opacity track |
| Sweep | a strip of light crossing the island once, on a press and when it appears in a toolbar (not Liquid Glass UI's page sweep, a WebGL page transition) | `.bl-glass-sweep`, one 650 ms transform track |

Tokens (`paint.ts`, per scheme, the page's only): `--glass-filter`, `--glass-filter-moving`, `--glass-rim`, `--glass-rim-width`,
`--glass-rim-light`, `--glass-shadow`, `--glass-solid` (the opaque body), `--glass-presence` (a sheet's morph fades the glass in).

### The API

`glass(e, { interactive, refraction })` (`runtime/web/src/glass.ts`) makes a view glass, `glass(e, false)` takes it away. `interactive`: a press
lights and sweeps it. `refraction`: its rim bends. Who calls it:

| Glass | Options |
| --- | --- |
| a `Button` with `.style(.glass)` or `.glassProminent` | interactive, refraction |
| a `ButtonGroup` (one island: its buttons draw none of it) | interactive, refraction |
| the bottom bar's capsule | interactive, refraction |
| `.glass()`, `.blur()` (a capsule), a search's plate | — |
| a menu, a popover, a list box, a hover card, a date picker, a sheet, a dialog and its actions | — |

The language keeps `.glass()`, `.style(.glass)`, `ButtonGroup` and `.blur()`; options in the language (`.glass(.regular, interactive:,
refraction:)`) are a later step, and until then each role takes the options above. Whether a glass is also a step of the paint ladder
(`.bl-surface`) is the caller's, as before. A view that was a flat material (a button's) stops being one when it becomes glass.

The flat material (`.bl-material`: a solid, subtle or outline button, a switch's track, a field, a chip, a card) is no glass: its fill under its
content, nothing behind it read, no rim.

### Efficiency

- **Nothing runs at rest.** Every motion is a finite Web Animations track on a transform or an opacity, on a layer made for it and removed
  when it ends. Alia's light moves one lap on its appearance and when the person comes to it, then rests (`wakeOnInteraction`). A test holds
  that no glass asks for frames or animates forever at rest (`glass-idle.test.ts`).
- **One backdrop an island.** The rim reads none; a group's buttons draw no layers.
- **Cheaper while scrolling.** While any scroll comes the root takes `data-bl-scrolling` and every glass frosts with the moving filter (half
  the blur, no lens); at rest the glass is as it always is.
- **The lens is baked rarely.** One shared ResizeObserver; a size is measured once it has settled (120 ms), to a 4 px step.
- **Who gets less.** Reduced motion: no light, no sweep, Alia's light at rest. Less transparency, more contrast, forced colours: the opaque body,
  a hairline, no backdrop. A modest device (4 cores or fewer, 2 GB or less): no lens, no light, no sweep.

### Android

The same design in the one Kotlin modifier (`Modifier.bloomGlass`, `Material.kt`, the Lens: a RuntimeShader over the screen's recorded
backdrop), Kyant's way: the backdrop recorded once into a shared layer and drawn shifted under each island through the effect chain (vibrancy ⇒
blur ⇒ lens), rebuilt only when what it reads changes; the cache the Android runtime keeps for its lenses lives inside it. It already refracts
and lights a press (`press`, `pressLift` uniforms). To do with the Android runtime's owner: the rim as above (in place of its edge sheen),
the sweep as a uniform, the shadow, and the tokens read from the same table as the web's. Alia's light already rests (`AwakeMillis`).

### iOS

SwiftUI draws the system's Liquid Glass: `MaterialPaint` (`Material.swift`) is `.glassEffect(.regular…)` with a tint and `.interactive()`;
a group is one glass capsule (`ToolbarGroup`), which is what `GlassEffectContainer` would make of shapes that touch, so it needs none; separate
islands that should melt into each other would use `GlassEffectContainer` and `glassEffectID`. Kotlin's guidance for Compose Multiplatform is
the same choice: the chrome is SwiftUI's own so the system draws its glass; an imitation is "visually similar but not identical".

## What was removed

On the web: the material rule the React kit left (`inputs.json` `material`: the live backdrop, the edge light's second backdrop filter and its
top-and-bottom masks, the baked and local backings), the bake of glass and flat materials (`--bl-backdrop`, `--bl-own-backdrop`), the live
marker (`bl-live`), the surface optics variables (`--bloom-surface-filter`, `-highlight-filter`, `-edge-glow`, `-corner-y`, `-presence`,
`-solid`) and the engine's functions that wrote them (`surfaceOpticsVars`, `edgeLightFilter`, `edgeGlowMask`), `.bl-blur`, and the first cut of
this work's module (`glass-motion.ts`, folded into `glass.ts`). A test fails if any of those names comes back (`glass-material.test.ts`).

## Consequences

- Solid, subtle and outline buttons, switches and fields lose the faint edge light they borrowed from the glass: they are flat.
- Menus, popovers and hover cards take the glass's shadow and rim in place of the menu palette's shadow.
- The lens is Chromium's only; the rest of the look is every browser's.
