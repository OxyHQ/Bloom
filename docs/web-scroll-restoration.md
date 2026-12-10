# Scroll restoration (`.restorationKey`)

A person scrolls a deck down, opens a profile and comes Back: the deck must be where they left it. The Codex-era kit did this by hand in 19 files (`use-scroll-restoration.web.ts`); the new Bloom had `restorationKey` on `VirtualList` and ignored it on the DOM (`restorationKey: () => {}`), so the deck of the home screen stood at 0 after Back.

## The modifier

```swift
ScrollArea { … }.restorationKey("feed")
ScrollView { … }.restorationKey("feed")
VirtualList(rows, { row in … }).restorationKey("rows")
SuggestionStack(prompts, { … }).restorationKey("deck")
```

The key names the scroller within its screen (two scrollers of one screen take two keys). It is declared on `ScrollArea`, `ScrollView`, `VirtualList` and `SuggestionStack` in `spec/language.json`, so the checker accepts it on all of them and every platform has to draw it.

## The web

A stack keeps the screens under the one in front (`docs/panel-navigation.md`, "Screens kept under the one in front"): a screen shown again by Back is the same nodes,
and its places (the document's offset and each box's, read when it was left) are written back synchronously, before the page is painted. A screen that is drawn again
(Forward, a reload) waits for its content as below. The rest of this section is the per-scroller `restorationKey` design that came before.

The document's own scroll is the browser's: `history.scrollRestoration` stays `auto`, which puts the window back on Back, Forward and reload. (The main panel's move to document scroll, in another branch, therefore needs nothing from this.) What the browser cannot know is a scroller inside the page, which is drawn again with its screen. `src/dom/scroll-restoration.ts` keeps those, by key, with the history entry the screen is drawn under:

| When | What |
| --- | --- |
| The navigator starts (`navigationRoot`) and after every push, replace, tab switch and Back | `enterScrollEntry()`: the entry gets an id (`history.state.bloomEntry`, the rest of the state kept) and its saved offsets are read once into memory (`sessionStorage` if the page kept any, else `history.state.bloomScroll`) |
| A keyed scroller is drawn | If its entry holds an offset above 0 for its key it goes there; when the content is not tall enough yet, once the browser reports that the scroller or its children changed size (`ResizeObserver`, told, never polled); until it lands, the person wheels, touches, presses or types in it, two seconds pass, or it goes away |
| A push (`navigationPush`) | `leaveScroll()` first: each live keyed scroller's `scrollTop` is read **once** into the entry's `history.state.bloomScroll` (one `replaceState`) and `sessionStorage` |
| Back or Forward (`popstate`) | The screen it leaves is saved into memory (its entry's state can no longer be written), then the entry it comes to is read |
| The page goes (`pagehide`, hidden) | The entry's offsets go to `sessionStorage` only: Chromium keeps a reload's history state as it was when the navigation began, so an unload-time `replaceState` is lost (measured) |

Nothing is written, measured or listened to while the person scrolls. A scroller whose restore has not landed is never saved (a Back that comes back before the content was there keeps the saved offset). A hidden scroller (a `display: none` tab page reads 0) is never saved either.

The modifier is `m$restorationKey` in `modifiers.ts`, a function of its own that applies the element a node built (which is the scroller in all four): a page that never calls it carries none of `scroll-restoration.ts` (checked in the Chromium run: the bundle of a page without the modifier has no `bloomScroll`).

What is not covered: a scroller that is a *window* (the browser's own restoration), a scroll inside a scroll under one key, and a restore into content that arrives later than two seconds.

## Android

`ScrollArea`, `ScrollView` and `VirtualList` take `restorationKey` (also `SuggestionStack`): their `ScrollState` or `LazyListState` is saved under that key (`rememberSaveable(key = …)`), not under the call's place in the tree. The stack keeps every screen it covers composed and every entry's state in a `SaveableStateHolder`, so a screen under a pushed one is where it was, and a keyed scroller also survives the screen being taken out of the composition (a tab page) and a restart of the process. A scroller with no key behaves as before.

## Tests

- `runtime/web/src/__tests__/scroll-restoration.test.ts` (jsdom, with the layout stubbed): the entry id, what is written and when, a restore that waits for the content, gives up, yields to the person, a reload through `sessionStorage` and its fallback to the state, Back and Forward.
- `crates/bloomc/scripts/scroll-restoration-chrome.mjs` (Chromium, over `crates/native/tests/scroll-restoration`): the measured case (a scroller at 300, to `/profile/pepe`, Back, again at 300), Forward and Back twice, a later place (640), a reload on the next screen, a reload on the screen itself, a `VirtualList` whose rows come a tick later, the deck open at its stop, a wheel after the restore, and no history write while scrolling.
- `crates/native/scripts/scroll-restoration-device.mjs` (an emulator): the same fixture on Android.
