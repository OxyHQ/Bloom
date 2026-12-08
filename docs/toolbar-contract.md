# Toolbars that coordinate: the contract

A screen's top toolbar, its bottom toolbar and the tab bar are one chrome ([screen and chrome](dom-web-app/screen-and-chrome.md)). This note is
what an app may rely on when they change together, and what Bloom decides for the app instead of each screen wiring it. The behaviour is the
original Mention's (its header, its bottom bar, the kit's top toolbar and bottom bar before the kit was removed), written as Bloom's rule.

## 1. Back is the router's

**A screen never declares its Back.** Bloom draws it where the stack the screen is in has a screen under it, and draws none where it has
nothing to go back to: a stack's first screen, a tab's page, a page opened by its address with nothing before it.

| | DOM | Kotlin |
| --- | --- | --- |
| Who knows | the navigator: every screen drawn over another gets `navigationBack` in its environment (`navigator.ts`) | the stack: a pushed layer is `LocalPushedScreen`, its Back the stack's `dismiss` |
| Who draws it | every top toolbar built in that screen takes it (`top-toolbar.ts`), so the one that is drawn has it, whichever level of the view declared the toolbar | `TopToolbar` (`Chrome.kt`): `back = onBack ?: (pushed && !hidden → dismiss)` |
| Pressing it | `navigator.go(-1)` | `dismiss()`, the platform's Back and the predictive gesture alike |

What a screen may still say:

- `.navigationBarBackButtonHidden()` (or `TopToolbar(…).onBack(none)`): this screen shows none even when pushed (an immersive reel).
- `.onBack(action)`: what Back does on this screen (a draft to keep, a step of a flow inside the screen). It is an interception, not a way to
  show a Back: in a stack, use it only on a screen that has a Back. Outside a stack (a dialog's or a sheet's own steps) it is the only Back there is.
- Content that must leave by itself (a "Go back" button of an empty state, a delete that closes the screen) calls `dismiss()`, which goes to the
  same place the drawn Back goes.

A screen that takes an `onBack: () -> Void` from its caller only to hand it to its toolbar is the wiring this rule removes. Mention dropped it
from every screen (29 files: the post, quotes, watch, hashtag, topic, trend graph, feeds, explore, search, profile, about, connections and the
signed-out page).

Where the original differs: a page opened by its address (`/saved` typed in the bar) showed a Back that went home. Bloom shows none there: the
stack has nothing under it, and the home is one press away in the tab bar or the sidebar.

## 2. A top button appears and leaves with its context

A toolbar's items are views like any other: an item inside an `if` of `.toolbar { … }` (or `.toolbarLeading`) is there while its condition
holds, and the row keeps its layout for the items that are left. The conditions are the app's (signed in, the reader's own profile, the route in
front); the toolbar draws what it is given. Examples in Mention: the profile's bell and message buttons only for another reader's profile and
only with a session; Notifications' settings beside "Ask Alia".

The DOM tells the chrome what a toolbar holds (`data-toolbar`: `none`, `back` or `content`), so a toolbar that is only Back gives way to an
inner one with content (one chrome, [screen and chrome](dom-web-app/screen-and-chrome.md) §1), and a toolbar that holds nothing keeps no row.

## 3. The bottom island folds with the FAB

The tab bar folds as the page scrolls, as the original's bottom bar did: down past the first 24 px of the page it folds to the island of the
selected tab, and the FAB beside it stays whole; scrolling up opens it, and at the top it is always open. A step under 3 px is not a change
of direction.

| | DOM | Kotlin |
| --- | --- | --- |
| Folding | `bottom-bar.ts` (`foldOnScroll`, `data-minimized`), the document's scroll and a bounded host's main scroller; `.minimize(progress)` drives it instead | not drawn: the tab bar stays open (gap) |
| The FAB | stays whole beside the folded island | stays where it is |

A screen that replaces the bottom bar (`.replacesBottomBar()`, a composer's own toolbar) hides both while it is in front; the original listed
those routes by hand (`/compose`), Bloom reads them from the screen.

## 4. The top toolbar and a docked strip are one bar

A screen's first sticky row (a profile's tab strip, Explore's tabs) docks under the top toolbar as the page scrolls. While it is docked the two
read as one bar: the toolbar's opaque fill and its edge follow the docked row, and a title with `.titleReveal(.onDock)` appears only then (the
profile's name by Back once its banner has scrolled away).

| | DOM | Kotlin |
| --- | --- | --- |
| The dock | the row pinned at `--bl-chrome-top` right under the toolbar (`m$sticky`, `.stickyIndices`), `design-tokens/toolbar-dock.ts` | `ToolbarDock` in `ScreenChrome` (`Chrome.kt`): the toolbar's fill follows the docked row |
| `.titleReveal(.onDock)` | the title shows once the row docks | the same (`TitleReveal.onDock`) |

## 5. What is not done

- Kotlin's tab bar does not fold on scroll (§3).
- Neither runtime morphs a toolbar item in or out (a fade or a width change as it appears); it appears at once.
- The deep-linked page's Back (§1) is a deliberate difference, not a gap.
