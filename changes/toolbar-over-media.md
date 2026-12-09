---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- A top toolbar over media: `TopToolbar(…).tone(.onImage)` (the original kit's `PageHeader tone="onImage"`), drawn by the DOM and Kotlin. While a video of its screen is under the toolbar's row it is only its glyphs, white over the picture (no glass on its controls, no edge effect, no docked fill) and a `.titleReveal(.onScroll)` title is not there; once the video has scrolled out from under it the toolbar takes its glass, its edge and its title back, over 200 ms. The DOM learns it from an IntersectionObserver whose root is the line of the toolbar's foot (nothing runs as the page scrolls; the change is opacity and colour); Kotlin from each `Video`'s place in the window (`ScreenScroll.media`). A reel, all videos, keeps the toolbar light. The contract is `docs/toolbar-contract.md` §6.
- `.titleReveal(.onScroll)` does something on the DOM: on a toolbar not over media the title arrives over the scroll's first 20 px (a scroll-driven animation), as Kotlin's does. It did nothing there, so a video's page showed its title over the player.
