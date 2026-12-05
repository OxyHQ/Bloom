# Layout audit of the DOM renderer: what measures, and what replaces it

The owner's principle: Bloom is fast and efficient and does nothing tricky; layouts only distribute; nothing is measured or calculated that the browser's layout
can do. This is an inventory of every use of measuring or script-driven layout in `packages/bloom-language/src/dom` on `claude/web-app4`
(`getBoundingClientRect`, `offsetWidth/Height`, `clientWidth/Height`, `scrollHeight`, `getComputedStyle`, `ResizeObserver`, per-frame `requestAnimationFrame`, CSS
variables that script fills in to place something), with its declarative substitute and what became of it. `claude/perf-declarative` audits the runtime of the DOM and of Kotlin:
its rows below say "perf-declarative" and are not duplicated here. (That branch had no commit of its own yet when this was written; `claude/chrome-match` had not touched
`top-toolbar.ts` either.)

## Done on this branch

| What | Was | Is |
| --- | --- | --- |
| Deck opening (`app-nodes.ts`) | A script spring wrote `scrollTop` every frame (a `getBoundingClientRect` and two `getComputedStyle` per press) | The browser's own smooth scroll on the stage's snap point (`stop.scrollIntoView`), off the main thread, nothing measured; instant under reduced motion |
| Centred title (`top-toolbar.ts`) | A `ResizeObserver` on both sides published `--bl-toolbar-side` | Three equal columns, `grid-template-columns: minmax(0, 1fr) minmax(0, auto) minmax(0, 1fr)`: the middle is the middle with nothing measured |
| `onEndReached` (`list.ts`) | A `scroll` listener read `scrollHeight`, `scrollTop` and `clientHeight` on every scroll event | An `IntersectionObserver` on a mark at the foot (`.bl-vlist-end`, `rootMargin` 240 px): a scroll costs the script nothing (the listener stays only where there is no observer, as in a test's DOM) |
| Listbox, chosen option in view (`listbox.ts`) | `offsetTop`, `offsetHeight`, `clientHeight` and `scrollTop` | `scrollIntoView({ block: 'nearest' })` |

### The backward step of the deck's scroll (root cause)

`gdeck` saw the scroll go back by a few pixels in the first frames, about once in three runs. The script spring was `1 - (1 + wt)e^(-wt)` with `t = (now - started)/1000`, where `now`
is the frame's timestamp that `requestAnimationFrame` gives and `started` was `performance.now()` read in the click handler. The frame's timestamp is the frame's start and can
come **before** `started`, so `t` is a few milliseconds negative; the formula is not monotonic below zero (at `t = -5 ms` it is `+0.0054`, at `t = +4 ms` it is `+0.0030`), so the
first frame wrote a larger offset than the second: a step back. Raising the test's tolerance (what I did first) hid it. The cause is gone with the script spring: the browser's
smooth scroll has no frame clock to be wrong against, and `gdeck` is strict again (a step back of half a pixel fails it); it passes ten runs of ten.

## Measured (Chrome, `gperf.mjs`: reads and callbacks per interaction, before → after)

Instrumented `getBoundingClientRect`, `getComputedStyle`, `offset*/client*/scroll*` size getters, `ResizeObserver` callbacks, `requestAnimationFrame` callbacks and long tasks
(`PerformanceObserver`), over each interaction plus 0.9 s; Gemies v84 in the preview, 1280 wide unless it says otherwise.

| Interaction | `getBoundingClientRect` | `getComputedStyle` | size getters | `ResizeObserver` callbacks | `rAF` callbacks | long tasks |
| --- | --- | --- | --- | --- | --- | --- |
| idle conversation (1.5s) | 14 → 10 | 0 → 0 | 8 → 6 | 0 → 0 | 118 → 108 | 0 → 0 |
| scroll the list 20 wheel steps | 32 → 32 | 0 → 0 | 18 → 18 | 0 → 0 | 117 → 105 | 0 → 0 |
| hover 6 rows of the thread | 10 → 10 | 0 → 0 | 6 → 6 | 0 → 0 | 98 → 91 | 0 → 0 |
| fold and unfold the sidebar | 34 → 30 | 0 → 0 | 18 → 18 | 42 → 40 | 103 → 108 | 0 → 0 |
| open the title (gemie page) | 4 → 2 | 0 → 0 | 0 → 0 | 2 → 1 | 110 → 109 | 0 → 0 |
| open the deck (click the cover) | 2 → 0 | 2 → 0 | 0 → 0 | 0 → 0 | 80 → 61 | 0 → 0 |
| focus the composer, open the mode menu, choose | 3 → 3 | 3 → 3 | 32 → 34 | 26 → 28 | 2211 → 2209 | 0 → 0 |
| 390: open the reveal drawer | 12 → 10 | 1 → 1 | 6 → 6 | 3 → 2 | 118 → 119 | 0 → 0 |

No interaction makes a long task before or after. The deck press fell from 2 + 2 reads and a script frame loop to none. `rAF` callbacks that stay are the avatars' (below), not the
interaction's: about 70 a second with an avatar on screen, and more while the composer is focused. The first row of "scroll the list" is the demo's streaming (`.scrollPosition` seeks the
tail as the reply grows), not the wheel.

## Still measuring, and what replaces it

| Where | What it measures | Declarative substitute | Status |
| --- | --- | --- | --- |
| `top-toolbar.ts` `measureReadingEdge` (`ResizeObserver`) | The toolbar's height, published as `--bl-reading-top/bottom` to pad the list and to place the 56 px fade | The toolbar in the list's own flow (`position: sticky; top: 0`, content behind it with no padding at all) and the fade's start as a token (the row's 56, the stacked title's 72 + 36 + gaps) instead of a measure | Needs a design with `claude/chrome-match` (it changes how the title is placed); fires on a size change only, never per frame. Not done: not low risk |
| `composer.ts` two `ResizeObserver`s | The start button's width and the action's size, for the field's padding and the action's room (`--bl-composer-start-width`, `--bl-composer-action-*`) | A grid whose tracks are the controls themselves (`auto 1fr auto`), the field's padding the track | Medium risk (the fold animates these); deferred |
| `composer.ts` `MutationObserver` and one `rAF` | A menu of the composer opening (`aria-expanded`), and handing openness to the composer that replaces it | `.bl-focus-composer:has([aria-expanded="true"])` for the open look; `inert` and the focus still need script, once per event | Partly declarative today; the CSS half is low risk, not done to keep one source of truth |
| `composer-states.ts` | `clientWidth` and `getComputedStyle` to draw the recording's wave on a canvas | SVG bars with CSS keyframes (`transform`) | Medium; deferred |
| `floating.ts` | `getBoundingClientRect` of the anchor, the panel's `offsetWidth/Height` and the viewport to flip and shift a menu (3 reads and 3 style reads per open) | CSS anchor positioning (`position-anchor`, `position-area`, `position-try-fallbacks`), when Firefox has it | Not baseline yet; deferred |
| `glass-presentation.ts` | The control's and the target's boxes, for the handoff morph | `document.startViewTransition` with `view-transition-name` | Medium; deferred |
| `list.ts` `scrollPosition` | Two `getBoundingClientRect` per seek and per settling frame (3 frames), because rows off screen are only estimated | `scrollIntoView({ block: 'start' })` and accurate `contain-intrinsic-size`; its jest test pins `scrollTo` | Medium; deferred |
| `list.ts` `MutationObserver` (empty state) | The body gaining or losing rows, to show the empty state and hide the body | `.bl-vlist:not(:has(.bl-vlist-row))` selectors | Low to medium; deferred (its tests read the `hidden` attribute) |
| `nodes.ts` dialog heading collapse | `offsetHeight` and `scrollTop` on every scroll to fade the heading | `animation-timeline: scroll()` | Medium; deferred |
| `nodes.ts` detent track, `sheet-drag.ts` | Boxes at the start of a drag | None: a drag needs the box once, at its start | Kept |
| `overlay.ts` | `getBoundingClientRect` for the focus trap and hit checks; the scrollbar's width once when scroll is locked | `scrollbar-gutter: stable` for the second | Kept / low value |
| `keyboard-overlay.ts` | The visual viewport's inset on resize and scroll | `env(keyboard-inset-height)` with `interactive-widget` | Not baseline everywhere; deferred |
| `app-nodes.ts` deck wheel | One `getBoundingClientRect` pair and two style reads when a wheel gesture starts, to know if the deck is short of its stop | `scroll-snap-stop` and a scroll-driven state, or a native snap alone (a notch sent back where it came from, which is why it is script) | Kept: once per gesture, none per frame |
| `app-nodes.ts` context menu | The box of the pressed row, to place the menu | The same as `floating.ts` | Deferred |
| `bottom-bar.ts` | `getComputedStyle(rail).direction` | `:dir(rtl)` | Low value |
| `insets.ts` | `getComputedStyle` of an element's padding | A token | Low value |
| `agent-avatar.ts` | One `rAF` loop ticks every avatar every frame (about 70 a second idle with one on screen) | Compositor animations (`transform`, `opacity`; Web Animations) per clip | perf-declarative |
| `alia-light.ts` | `offsetWidth/Height` and an observer for the light's canvas | Gradients and `@property` animation | perf-declarative |

CSS variables that script sets from a **value the program gave** (`--bl-avatar`, `--bl-icon`, `--bl-chat-collapsed-width`, `--bl-editor-rows`, `--bl-vlist-item`, the dialog's width and padding) are
tokens, not measures, and stay.
