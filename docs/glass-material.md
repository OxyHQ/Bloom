# One glass material

Bloom draws every glass thing with one material: the bottom bar's capsule, a top toolbar's islands, a `ButtonGroup`'s island, a glass
button alone, `.glass()`, `.blur()`, a search's plate, the video player's controls, menus, popovers, sheets and dialogs. The decision is
[ADR 0015](adr/0015-one-surface-one-glass.md); it replaces [ADR 0014](adr/0014-one-glass.md)'s WebGL glass.

## What it is

Android's glass from before 2026-12-10 (`GlassRecipe`, `bloomGlass`, restored in Bloom `3f961a48e`), its numbers in `spec.glass` and read
by every runtime. There is no clear glass: every glass is tinted and blurred.

| Layer | What it draws | Web (`.bl-glass`, `nodes.css`) | Android (`GlassRenderer`, `GlassShaders.kt`) |
| --- | --- | --- | --- |
| Body | what is behind, blurred 5 dp (a floating panel's, `overlay`, 10 dp, so the text behind it does not read), saturated (1.2 light, 1.3 dark), its levels lifted (black 0.4 light; 0.125 and a roll-off of highlights dark) | `::before`, `backdrop-filter: var(--glass-body)`: blur, then `saturate` `contrast` `brightness` (the levels as a line); `--glass-overlay-body` on `[data-bl-glass=overlay]` | the recorded backdrop through `createBlurEffect` (`BlurDp`, a panel's `OverlayBlurDp`) and the face shader (`face`) |
| Veil | the theme's background over the body, 20 % light, 12 % dark; a floating panel's (menu, popover, hover card, select, date picker, dialog, sheet: `overlay`) 85 % light, 78 % dark; a tinted glass: its own colour, 72 % | `::before`'s background, `--glass-veil` of `--glass-tint` or `--background` (`--glass-overlay-veil` on `[data-bl-glass=overlay]`) | the face shader's `tint` |
| Rim | a line 1 dp inside the edge, the glass under it passed through vibrance (gain 0.9117 × saturation 1.29, + 0.1471); full above and below, 0.55 on the sides in light | `::after`, `backdrop-filter: var(--glass-rim)` masked to the ring and the light's direction | `glassVibrant`, `rimAlpha` |
| Shadow | none, nor an inner band (the owner's call: no shadow he did not ask for) | none | none |
| Lens | none: nothing behind is bent, and no glow spreads inward from the rim | none | none (`overlay_glass.rs`) |

The scrim, behind every modal: `spec.glass.scrim`, `#0f0f0f` at 73 % over the page blurred 16 px and saturated 1.8 (web `--scrim-color`,
`--scrim-filter`; Android `OverlayBackdrop`; iOS the same numbers). A modal's panel (a sheet, a dialog) reads what is behind through the
scrim: on the web its glass samples the page under `.bl-backdrop`; on Android the panel's window draws the scrim and its glass samples the
presenting window, so the renderer lays the scrim's wash, blur and saturation over that sample as the scrim fades in
(`GlassSurfaceState.scrim`). A menu is blurred as every glass is (5 dp), on Android as on the web.

A glass in a screen's or a sheet's content (a video's mute button, the composer in Ask Alia's sheet) blurs what is behind it as the web's
does. Android has no backdrop filter and a display list cannot hold itself, so the content is recorded once (`ScreenBackdrop`, the same
recording the toolbars' islands sample) and the content's host (`ContentGlassHost`, after the content and before the toolbars) draws each
such glass and its content where its view is, clipped as its view is; the view draws nothing in its place and keeps its touches. A solid
surface (`bloomMaterial`: a card, a toast, a field) is its fill alone, as the web's `.bl-material`: no rim, sheen or lens (`content_glass.rs`).

The Android host checks the visibility of each control's navigation layer at draw time. A covered page can keep its
composition and measured coordinates for Back. Its glass stays hidden until that layer is visible again.

## How the web draws it

- The island reads no backdrop itself: its two pseudo-elements do, siblings under its content in its stacking context (`isolation`). The
  compositor draws both from the page's real pixels on every frame, a scroll's included: no picture of the page, no canvas, no WebGL, no
  observer, no frame asked for, no storage.
- Nothing may make the island a backdrop root while it shows: no opacity, filter, mask or blend on it. A panel fades in by its layers and its
  content, never by its own opacity (`floating.css`, `dialog.css`); `glass.test.ts` fails on a glass host that fades or blurs itself.
- A group's buttons draw none of it: the group is the island.
- Less transparency, more contrast or forced colours: the opaque body (`--glass-solid`) and a hairline.

## Measured (Pixel 10 Pro, Chrome, 412 × 915, Mention's Home with 60 coloured tiles, 3000 px touch scroll, 2026-12-10)

| | Frames over 20 ms per scroll (mean of runs) | Over 33 ms | p95 | Glass JS at rest | Canvas memory |
| --- | --- | --- | --- | --- | --- |
| No glass | 6 | 0.8 | 16.8 ms (25 when the feed loads) | — | 0 |
| This glass | 8 | 0.8 | 16.8 ms (25 when the feed loads) | 0 | 0 |
| ADR 0014's WebGL glass | 12.5 | 4.8 | 33.3 ms | 13–73 rAF in 3 s | 13–15 MB (Gemies 4.5) |

A rim that also read 8 px of the page around the island (a ring layer reaching past it, blurred) cost about as many slow frames as the WebGL
glass and was left out: the rim takes the colour of the glass under it, as Android's does.
