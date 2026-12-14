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
| `solid` | cards, toasts, fields | `.bl-material` (`--bl-fill`), `--surface-hairline` (an elevation is the hairline, never a shadow) | `flatMaterial` | the theme colour |
| `glass` | every Button but a plain one (one base, below), islands, the bottom bar, search; and, at the `overlay` level (the same glass under a more opaque veil and a wider blur, `spec.glass.overlay`), menus, popovers, hover cards, selects, date pickers, sheets, dialogs | `.bl-glass` (`glass(e)`, `glass(e, true, 'overlay')`, `glass.ts`) | `bloomGlass`; panels `OverlayVeil*`, `OverlayBlurDp` | `glassEffect`; panels `.glass(.overlay)` |
| `scrim` | the one backdrop behind every modal | `.bl-backdrop`, `--scrim-color`, `--scrim-filter` | `OverlayBackdrop` | the same numbers |

No component paints its own background, blur or rim outside these, and nothing casts a shadow (the owner's call, 2026-12-10: no shadow he did not ask for; `no-shadow.test.ts`). There is no clear glass.

### The glass

Android's recipe from before 2026-12-10, its numbers in `spec.glass` (light and dark), generated into the web's `--glass-*` tokens per
scheme (and per `.colorScope`) by `runtime/web/scripts/dom/generate.ts`: the backdrop blurred 5 dp, saturated, its levels lifted, under a
veil of the theme's background (in light, the background one surface step toward the foreground, `spec.glass.light.step`, the step
`surfaceFillOn` takes, at the tinted share 0.72: revised 2026-12-13 after the owner found light mode "all white" next to the React
original, whose surface buttons were that fill at 0.72; a thin veil of the page's own background over a lifted body reads as white; dark
keeps its thin background veil, and a floating panel keeps the background at the overlay's veil); a rim one point wide whose colour is the glass under it through Android's
vibrance, lit above and below. On the web the body and the rim are the island's two pseudo-elements, each a `backdrop-filter` the compositor
draws from the page's pixels on every frame: no picture of the page, no canvas, no WebGL, no observer, nothing at rest. The island itself
never fades, blurs, masks or blends (it would become a backdrop root and its layers would read nothing): panels fade by their layers and
content.

Measured on the Pixel 10 Pro (the glass note has the table): scroll frames as without glass within the run-to-run noise, against the WebGL
glass's p95 of 33 ms and five frames over 33 ms a scroll; 0 bytes of canvas against 13–15 MB; no JavaScript at rest or in a scroll.

Deleted: `glass-engine.ts`, `glass-snapshot.ts`, the WebGL half of `glass.ts`, Kyant's nine-slice rim, `--glass-filter` and the Liquid
Glass UI and Kyant entries of `NOTICE` for them (Liquid Glass UI stays for `sweep.ts`).

### One Button (phase 2)

`Button` is the one control that presses. Sizes: `compact` (28, glyph 16, a 44 target under touch that reaches past its box and takes no room, as Android's `clickable` does; the owner's parity call, 2026-12-10), `regular` (36 under a fine pointer, 44
under touch: every Button's unless it says, a `ButtonGroup`'s too) and `large` (44, 52 under touch, glyph 24); the older rungs (`xs` … `xl`)
still draw until the apps have moved. Styles `solid`, `glass`, `subtle`, `outline`, `plain` (`glassProminent` is glass tinted); glass never
changes the size. Shapes `pill`, `circle`, `squircle` (CSS `corner-shape: squircle`, Bloom's superellipse table on Android, the continuous
corner on iOS; square when icon-only) and `rounded` (27.4 % of the height: 17 of 62, Mention's compose button). Tint (`.inverse`: the theme's text as the fill and its background as the label, per scheme and colour scope), icon, label, `.loading`, `.badge`, `.selected` (`.pressed`
its older name) and `.fullWidth()`. The web's sizes are `--bl-control-compact`, `--bl-control-regular` and `--bl-control-large`; Kotlin's
`ButtonSize`, Swift's `Tokens.ButtonSize`. Two colour roles go with it: `.wash` (the theme's text at 8 %, translucent: a chosen Button's pill, a soft press over a bubble) and `.mediaScrim` (what a press or a caption sits on over a picture).

An icon button is no component of its own: `Button(icon: .close, label: "Close")` is the compiler's spelling of the Button configured
as Bloom's own icon buttons are (`Button(Icon(.close)).iconOnly().tint(.neutral).style(.plain).shape(.circle).size(.compact)`, named by its
label); a modifier after it replaces the default it names (`.style(.subtle)`, `.size(.regular)`). With no label, a glyph that is one of
Bloom's words (close, more, share, edit, delete, add, search, copy, back, send) is named by that word in the person's language
(`String.common(.close)`). Every backend draws it so: the web through the lowering, Kotlin and Swift from the written form
(`bloomui::icon_button`).

**One base (the owner's rule, 2026-12-13).** Every Button in every Oxy app stands on one base: the glass of the toolbar's buttons and of
`ButtonGroup`'s island, its light rim the hairline, no shadow. The only difference between Buttons is the tint, from theme roles: `glass`,
`outline` and the neutral tone are the neutral glass (Edit Profile, Following); `subtle` is the glass in the tone's soft colour (the subtle
wash laid over the card, opaque, then veiled); `solid` and `glassProminent` are the glass in the tone's colour (Follow's prominent form, Save,
a FAB); `.colors(…)` and `.inverted()` tint it with their fill; `.tint(.danger)` is the destructive one. Chosen (`.selected`), it takes the
palette's pressed tint; disabled, the neutral glass under the disabled ink. `plain` has no base. The web draws it with `.bl-button.bl-glass`
and `--glass-tint`, Android with `bloomGlass(GlassValue.regular.tint(…))`, iOS with `BloomMaterial.glass`, `.glassProminent` and `.tinted`.
This supersedes #2016's outline (a one-pixel border, no fill) and the solid material under solid and subtle Buttons. `FollowButton` is
`solid` in the `action` tone by default (the theme's tertiary, its label the tertiary's own ink; the owner's call, 2026-12-14) and
Following the neutral glass; `SocialButton` stands on the same base.

What each former button-like piece is now (none draws a size, a fill, a state or a shadow of its own):

| Piece | Button configuration |
| --- | --- |
| FAB | the accent's tinted glass, `large`'s type, rounded 17 (Mention's compose button), 62 whatever its shape (`--bl-control-fab`, the bottom bar's height); `.shape(.circle / .squircle / .pill)` changes only its outline |
| Chip | compact, subtle or outline, a pill, `.selected` |
| Segmented control | a `ButtonGroup` of Buttons; the one chosen `.selected`, on the island's `.wash` pill |
| Bottom bar tab | plain, a pill, glyph over name; the tab in front on the capsule's `.wash` pill (the bare bar's plate is the theme's muted). Android keeps its one sliding pill under the tabs (the same `.wash`), which follows a drag across the bar |
| Dialog close | glass, a circle, icon-only |
| Toast action / close | plain, compact (the close icon-only, a circle) |
| Error retry | solid |
| Text field clear, reveal, search toggle, search cancel | plain (the floating search's cancel glass), a circle, icon-only, compact (the toggle and cancel regular) |
| Code block copy, composer tile remove, breadcrumb `…`, date picker arrows | icon-only, compact (the tile's remove a glass circle) |
| Video player controls, media viewer arrows and Share | glass circles at the toolbar's size (`regular`; the centre replay `xl`) |

Still their own `<button>`, because they are other concepts (`one-button.test.ts` names each, and the list only shrinks): a switch, a select's
field, the phone field's country select, a calendar's day, a table column's sortable header, a disclosure row's trigger, a tab strip's tab, a
suggestion row of the composer, a deck column's resize handle, the media viewer's picture tile and the scrim. Two button-like pieces are listed
as still to move: a post's action (to be `Button(Icon, count).style(.plain).size(.compact)`) and a suggestion card's action.

### Guards

- `glass.test.ts`: the glass is a class, its source holds no canvas, observer, storage or frame; the island reads no backdrop itself; no
  glass host fades or blurs itself; every number is a theme token.
- `glass-material.test.ts`: none of the WebGL glass's names come back.
- `backdrop.test.ts`: the scrim is declared once, from its tokens.
- `one-button.test.ts`: a raw `<button>` is made only by `buttonNode`, or by a control of another concept on its list.
- `no-shadow.test.ts` (web) and `no_shadows.rs` (Android, iOS): nothing casts a shadow; both lists are empty.
- `bloom check` warns (B0500) on a button made by hand (`.onPress` on a stack, text, icon or label that paints itself or says
  `.role(.button)`), on a repainted Button (`.corner` or `.padding` on a Button or FAB) and on a look chosen by the scheme (`.when(.dark)`),
  each naming the Button configuration or token to use; it rejects (B0500, an error) a Button or FAB with a base of its own (`.background`,
  `.border`, `.borderColor`, `.ring`, `.glass` or `.blur`), naming `.tint(…)`, and a pressable (`Card`, a stack, a group) whose face
  paints a base of its own around a lone glyph or label (`Card { ZStack { Icon(…) }.background(…).corner(.full) }.onPress { … }`, a
  painted stack around one `Text`); a row spanning its list (`.frame(width: .full)`) and a tile that clips a picture (`.clipped()`,
  `.aspectRatio`) are content, not buttons.
- `button-base.test.ts` (web): every style but plain is the glass class, with no border and no flat material; `SettingsLayoutTests` (iOS):
  each style's material is the glass base.

## Consequences

- The glass looks the same from its first frame (no frost-then-WebGL jump) and reads the page's real pixels: cross-origin images, video,
  shadows and pseudo-elements are behind it as they are.
- The rim takes the colour of what is under the glass, not of what is beside it (a reach past the island cost as many slow frames as the
  WebGL glass).
- Firefox and Safari draw the same CSS (Safari with `-webkit-backdrop-filter`); where `mask-composite` is missing the rim is uniform.
