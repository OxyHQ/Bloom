---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
existing: changed
approved: 'the owner, 2026-12-14: one top chrome stack, its fill follows what lies beneath'
---

- One top chrome stack per screen (ADR 0020), the same model on the web, Android and iOS: the top toolbar, the row pinned under it
  (`.stickyIndices`: a feed's tab strip, folded or not) and the top content between them (`.floatingContentAnchor()`). The toolbar and
  the strip are filled exactly when scrolled content lies beneath them and transparent at rest: a strip resting at the toolbar's foot
  no longer makes the toolbar opaque before anything has scrolled. Only the live strip counts (the first one shown): a kept tab behind
  the one in front never speaks for the screen (the toolbar stayed transparent with posts under the strip), and a strip folded by its
  `Collapsible` leaves the stack as it shuts (Mention's Home stayed opaque after its logo folded the tabs). A bar's own hairline gives
  way to the strip's line once it is held. The derivation is one function on the three platforms, held to the same cases
  (`runtime/conformance/chrome-stack.cases`).
- The stack's height (the toolbar and the strip it holds) is what sits under the chrome reads: the "N new posts" line, a focused
  row's place (`j`/`k`) and a tab's place under the strip.
- A pull the toolbar's own view draws (`.refreshable`'s `onPull`, Home's mark) stretches the whole stack and the content goes down
  with it in the same frame and back as it is let go, instead of the toolbar stretching over still content.
- A sheet that holds a screen with its own top toolbar draws its grabber inside that toolbar's chrome, its first row: the grabber, the
  toolbar and its edge are one chrome, and the fade starts at the chrome's foot, never under the grabber (the web and Android; Bloom's
  iOS sheets draw no top toolbar of their own yet).
