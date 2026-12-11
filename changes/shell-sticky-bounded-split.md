---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- Web: `.sticky()` holds its view on every page that uses it. The stylesheet's `[data-sticky]` rule was kept only on a page with a list's dock mark, so `AppShell`'s sticky sidebar and context column in the document scrolled away with the page (12 -> -944 in the shell browser checks).
- Web: a bounded `AppShell` (`scroll: .bounded`) scrolls each of its screens again: a screen in its own cells (a side column, the main card, each screen of a split column) is the scroller of its content, as tall as its cell, its toolbar sticky at its top. Its screens grew as tall as their rows, past the window, and nothing scrolled them.
- Web: a Deck's engagement panel can be dragged taller than it opened. Its handle measured what the panel holds beyond its box from its inner scrollers, which no longer scroll (the card is the scroller of its screen), so the card above could not be lifted; the arrow keys only went the other way.
- Web: a Deck's card keeps its least height (224, an engagement panel 128): the bounded host's rule zeroed it, and the handle could squeeze the card above to nothing.
- Web: the shell's main stack keeps where its screen was scrolled when the layout moves it (the Deck turned off or on, the window across `lg`): the place was its own scroller's, and the screen is now scrolled by its host (a Deck card, the page).
