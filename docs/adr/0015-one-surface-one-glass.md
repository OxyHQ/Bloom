# ADR 0015: One Surface, one glass, one Button

- **Status:** accepted 2026-12-10 (the owner approved the UI audit's architecture, with one change: there is no clear material, every surface
  is tinted and blurred). Phase 1 (Surface and glass) lands first; phase 2 (one Button) follows. Replaces [ADR 0014](0014-one-glass.md)'s web
  glass.
- **Builds on:** [the glass note](../glass-material.md), [the toolbar contract](../toolbar-contract.md) §7.

## Why

The audit (2026-12-10) found three systems where there should be one: about 17 ways to paint a background on the web and 6 on Android; a web
glass made of two materials at once (a CSS frost and a WebGL renderer over a JavaScript picture of the page, 73–240 ms a picture on Mention's
Home, 13 MB of canvases, its rim never updated during a scroll, its numbers constants outside the theme); and about 20 button-like nodes in
Bloom plus about 230 hand-made pressables in the apps. The owner's rules: one implementation per concept, theming from the root, the same
look on web and native, near-zero idle cost and fast scroll, pure flow layout, guards so apps and SDKs cannot re-implement.

## Decision

### Surface: three materials, numbers from the theme

| Material | What | Web | Android | iOS |
| --- | --- | --- | --- | --- |
| `solid` | cards, toasts, fields, solid/subtle/outline buttons | `.bl-material` (`--bl-fill`), `--surface-hairline`, `--surface-elevation-*` (the spec's shadow roles) | `flatMaterial` | the theme colour |
| `glass` | glass buttons, islands, the bottom bar, search, menus, popovers, sheets, dialogs | `.bl-glass` (`glass(e)`, `glass.ts`) | `bloomGlass` | `glassEffect` |
| `scrim` | the one backdrop behind every modal | `.bl-backdrop`, `--scrim-color`, `--scrim-filter` | `OverlayBackdrop` | the same numbers |

No component paints its own background, blur, rim or shadow outside these. There is no clear glass.

### The glass

Android's recipe from before 2026-12-10, its numbers in `spec.glass` (light and dark), generated into the web's `--glass-*` tokens per
scheme (and per `.colorScope`) by `runtime/web/scripts/dom/generate.ts`: the backdrop blurred 5 dp, saturated, its levels lifted, under a
veil of the theme's background; a soft dark band inside the edge; a rim one point wide whose colour is the glass under it through Android's
vibrance, lit above and below. On the web the body and the rim are the island's two pseudo-elements, each a `backdrop-filter` the compositor
draws from the page's pixels on every frame: no picture of the page, no canvas, no WebGL, no observer, nothing at rest. The island itself
never fades, blurs, masks or blends (it would become a backdrop root and its layers would read nothing): panels fade by their layers and
content.

Measured on the Pixel 10 Pro (the glass note has the table): scroll frames as without glass within the run-to-run noise, against the WebGL
glass's p95 of 33 ms and five frames over 33 ms a scroll; 0 bytes of canvas against 13–15 MB; no JavaScript at rest or in a scroll.

Deleted: `glass-engine.ts`, `glass-snapshot.ts`, the WebGL half of `glass.ts`, Kyant's nine-slice rim, `--glass-filter` and the Liquid
Glass UI and Kyant entries of `NOTICE` for them (Liquid Glass UI stays for `sweep.ts`).

### One Button (phase 2)

`Button` with sizes `compact`, `regular` (the default) and `large`; styles `solid`, `glass`, `subtle`, `outline`, `plain`; shapes `pill`,
`circle`, `squircle`, `rounded`; tint, icon, label, loading, badge, selected and full width. FAB, Chip, segmented items, bottom tabs, a
dialog's close, a toast's actions, the gallery's and the video player's controls are configurations of it, and the apps' hand-made
pressables become Button configurations.

### Guards

- `glass.test.ts`: the glass is a class, its source holds no canvas, observer, storage or frame; the island reads no backdrop itself; no
  glass host fades or blurs itself; every number is a theme token.
- `glass-material.test.ts`: none of the WebGL glass's names come back.
- `backdrop.test.ts`: the scrim is declared once, from its tokens.
- Phase 2 adds `bloom check` rules against hand-made pressables and backgrounds outside Surface in apps and SDKs.

## Consequences

- The glass looks the same from its first frame (no frost-then-WebGL jump) and reads the page's real pixels: cross-origin images, video,
  shadows and pseudo-elements are behind it as they are.
- The rim takes the colour of what is under the glass, not of what is beside it (a reach past the island cost as many slow frames as the
  WebGL glass).
- Firefox and Safari draw the same CSS (Safari with `-webkit-backdrop-filter`); where `mask-composite` is missing the rim is uniform.
