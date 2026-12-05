# The web scrollbar (DOM runtime)

Every scroller the DOM runtime draws (`ScrollArea`, `VirtualList`, the chat thread, the sidebar, menus, sheets, text fields, code blocks) has one thin scrollbar in the theme's colour. It is CSS only, in `packages/bloom-language/src/dom/page.css`: no script measures, no overlay is drawn, and the browser keeps its own scrolling (wheel, touch, keyboard, drag, rubber-band).

## What the React kit did (the oracle)

`src/layout/ScrollBar.web.tsx` and `ScrollAreaBar.web.tsx`: the browser's bar hidden (`scrollbar-width: none`) and an overlay thumb drawn over the content by script. 4px thick (`md`: 6px, +2px under the pointer), fully round, `textTertiary` at 50% (75% on the bar, 90% held), 2px from the edge, shown while scrolling and 0.9s after, hidden when nothing scrolls, no content width taken. Modes `scroll` (default), `hover`, `always`, `never`. Measured on the old Gemies web build: thumb 4px wide, `border-radius: 999px`, opacity 0.5 after a wheel. Gemies RN passed `scrollbar="never"` on its lists and `sidebarScrollbarSide="start"` on the sidebar.

## What the DOM does now

| Rule | Value |
| --- | --- |
| Every element | `scrollbar-width: thin; scrollbar-color: color-mix(in srgb, var(--faint-foreground) 50%, transparent) transparent`, under `:where(*)` (zero specificity: any component rule still wins) |
| Colour | `--faint-foreground` is `textTertiary`. It is a `light-dark()` variable, so light, dark, `prefers-color-scheme` and a scope that redefines it all work, because the rule is on every element |
| `.scrollbar(.never)` | `data-scrollbar="never"`: `scrollbar-width: none` (the older `hidden` is read the same) |
| `.scrollbar(.hover)` | the thumb is transparent unless the pointer or the keyboard is inside the scroller |
| `.scrollbar(.always)` | as the default, and kept on a touch screen |
| Touch (`hover: none` and `pointer: coarse`) | `scrollbar-width: none`: a finger scrolls, nothing is drawn |
| Safari before 26.2 (no `scrollbar-color`) | the same bar from `::-webkit-scrollbar*`, only inside `@supports not (scrollbar-color: auto)` |

`.scrollbar` also reaches `VirtualList` now (it was ignored). Chrome and Firefox ignore `::-webkit-scrollbar` once `scrollbar-width` is not `auto`, which is why the standard properties and the fallback are in two `@supports` blocks and never both.

## What CSS cannot do, said plainly

- The old bar took no width on any platform. A CSS bar on Windows and Linux (classic scrollbars) takes its width from the content, about 8px for `thin`. On macOS and on phones the system bar is an overlay and takes none.
- The old bar showed while scrolling and faded 0.9s later on every platform. Now that is the system's job: overlay platforms do it, classic ones keep the thumb while there is something to scroll. `hover` hides it until the pointer arrives.
- Thumb states (75% on the bar, 90% held) and the +2px grow need script or `::-webkit-scrollbar`, which the standard properties disable. They are dropped on purpose.

## Android (Kotlin) and iOS

No indicator, by decision. The old Gemies RN app hid it everywhere (`showsVerticalScrollIndicator={false}` on every list and screen), the React kit's native default was hidden since `native-scroll-default`, Compose draws none, and a phone's overscroll and momentum are their own cue. The compiler accepts `.scrollbar(.never)` on `ScrollArea` and reports `.scroll`, `.hover` and `.always` as unsupported, which is the honest answer. Add a thin indicator only if an app asks for `.always` on a screen of a long fixed list.

## Checks

- `src/dom/__tests__/scrollbar.test.ts`: the shipped CSS as a golden, no colour of its own, zero specificity, touch rule, fallback only without `scrollbar-color`, and the attribute on `ScrollArea` and `VirtualList`.
- Real paint, Chromium headless with the classic flags removed (`--hide-scrollbars` is a Playwright default): light, dark, a re-themed scope, `hover`, `never`, `always`, a horizontal row, a textarea, a touch viewport (every `scrollbar-width` is `none` except `always`), and the live Gemies web with the rules injected: the main thread and the sidebar both draw the thin bar where they drew the default one.
