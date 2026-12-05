# The DOM renderer draws Gemies' web app (branch `claude/web-app3`, 2026-12)

What this branch changed in the DOM renderer (`packages/bloom-language/src/dom`, `crates/lang/src/emit/dom.rs`) so that the Gemies app compiles for the web from
the same `.bloom` sources as Android, and what the app still has to do (the patches here). Checked in Chrome against the app at `e9731e89a`
(`gemies-native`) built with `bloom build web --renderer dom`.

## DOM changes

| Area | Change | Where |
| --- | --- | --- |
| Top toolbar | A centred title (`.titleAlign(.center)`) is centred over the toolbar, not between its sides: three columns, the side ones as wide as the wider side (`--bl-toolbar-side`); the controls hang from the first 56 px line. | `top-toolbar.ts`, `nodes.css` |
| Top toolbar | The overlay placement set on the content holds when `.underlay` wrapped it before the toolbar was attached (the list began under the toolbar's row and cut the bubbles off). | `top-toolbar.ts` (`attachTopToolbar`) |
| Scroll edge | `.scrollEdge(.softToolbar)`: the 17-stop smoothstep over the 56 px above a toolbar's foot (top) or top (bottom), any pointer, no blur or fill, the list clears the bars. | `nodes.css` |
| Chat shell | `sidebarCollapsed` and `collapsedSidebarWidth` in the options record fold the docked sidebar (animated column, `inert` while folded). | `chat-shell.ts`, `nodes.css` |
| Modifiers | `.onHover(enter, leave)` (pointer over, or focus inside; never a touch), `.allowsHitTesting`. A mouse's right click runs `.onLongPress`'s action. A child that grows marks itself (`data-grows`) so the stack holding it fills its column. | `modifiers.ts`, `emit/dom.rs` |
| Markdown | A code block or a table scrolls inside its own box and does not take part in its container's width (`contain: inline-size`); images are `max-width: 100%`. | `nodes.css` |
| Composer | The focus composer stays open while a menu of its own holds the focus, takes the focus back when that menu closes with nothing focused, hands its openness to the composer that replaces it (choosing the mode rebuilds it) and folds on Escape. | `composer.ts`, `nodes.css` |
| Deck | The opening glides on the native spring (about 330 ms, none under reduced motion), from the first cover and the wheel. | `app-nodes.ts` |
| Typing bubble | The bubble is a pill inside its node, so the node's `.padding` is room around it, not its inside. | `chat.ts`, `nodes.css` |

## Chrome checks (`chrome-checks/`)

Playwright scripts against a served build (`gtoolbar`, `gcollapse`, `ghover`, `gcomposer`, `gdeck`, `gtyping`, `gdeep`, `gaudit` against the app on :4317;
`gsoft` and `gmd4` against the harness apps `softedge-App.bloom` and `mdedge-App.bloom`, :4393 and :4394).

## App patches (`gemies-web-check4.patch`, `gemies-sidebar-fold.patch`)

- `DrawerChrome.web.bloom`: the docked drawer's glyph calls `MenuState.shared.collapse()`.
- `MenuButton.web.bloom`: docked and folded, it draws the menu button that calls `expand()` (read `MenuState` from a member: a direct read of the shared model is not observed).
- `App.bloom`: `sidebarCollapsed: menu.collapsed, collapsedSidebarWidth: 0` in the shell's options. Not applied to `gemies-native`: Android's Bloom of `5dd3f153a` does not compile it.
- SDK `ThreadActions.web.bloom`: `ThreadHoverFrame` uses `.onHover`, `ThreadActionReveal` uses `.opacity` and `.allowsHitTesting`, so the actions beside a bubble show only on hover or focus.

## Known gaps (the app's, not the renderer's)

- `CHAT_BUBBLE_MAX = 304` is a phone value used on every width and for Alia's plain replies; Codex's bubble is 80 % of the column.
- The "Preview" badge is centred on the window (x 640 at 1280) and not on the panel (764), touches the panel's top edge, and overlaps the portrait at 390.
- The selected pinned tile is a lime disc with no check glyph; in selection mode the drawer header has two close buttons (the docked one should be the collapse glyph).

## Merged build (branch `claude/web-app4`: web-app3 + chrome-match + avatars + composer-islands + frame-fraction)

Builds `claude/gemies-native-next` at `460ebfdb8` (v79). Conflicts were in generated files (regenerated: `generate.mjs`, `scripts/dom/generate.ts`,
`generate-portable-composer.mjs` with `BLOOMC`/`BLOOM_NATIVE`) and in `PortableComposer.bloom` (the pill keeps `hasAttachments`, the chat layout is the islands).

| Area | Change |
| --- | --- |
| `defineTokens` | The DOM resolves `@oxy.so/bloom-language/core` to `app-tokens.ts` (a table of values): the app's `GemieMark.bloom` declares its avatar sizes with it. |
| Tabs | `Tab(…).badge(…)` is still the table's tab (its icon's glyph was left empty, so the Activity tab drew nothing). |
| Drawer | A top toolbar with `.scrollEdge(.softToolbar)` floats over its list whatever the placement says: the viewport is the screen, the list starts below the toolbar's real height, and the list fades over it. |
| Stacks | A stack that grows also shrinks, so a bubble capped at `"4/5"` is 4/5 of the room there is (it overflowed the screen at 390). |

Patch `gemies-web-check6.patch`: the web patches of `gemies-web-check4.patch` reconciled with v79, and a new `SidebarHover.web.bloom` (the sidebar's rows hover through `.onHover`).
New checks: `gdrsoft.mjs` (the real drawer's fades), `gtab.mjs` (the bar and the Activity badge).
