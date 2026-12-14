# ADR 0020: one top chrome stack

Status: accepted (the owner, 2026-12-14: "Bloom components must talk to each other, share things, reuse code").

## Context

What sits at the top of a screen was decided in several places, each with its own copy of the state:

- the top toolbar watched the page's scroll for its edge (`top-edge-scroll.ts`, Kotlin's `ScreenScroll.offset`);
- a list's pinned row docked the toolbar on its own (`dock.ts`: the first dock mark a screen ever had named the timeline; Kotlin's
  `SpeakForScreen`: the first list composed spoke for the screen), and the toolbar took its opaque fill once the row rested at its foot;
- the "N new posts" pill (`floatingLineTop`, `.floatingContentAnchor()`), a focused row (`list-keys.ts`' `pinnedHeight`) and a tab shown again
  (`tab-transition.ts`' `dockAt`) each measured the chrome again.

Two failures came out of those copies. The toolbar stayed transparent while the posts were under the tabs when the strip that docked it was a
kept tab behind the one in front (its mark, or its list, still spoke for the screen). And on Mention's Home the toolbar stayed opaque once the
logo's tap folded the strip away: the folded strip's mark still rested at the toolbar's foot, so the toolbar was "docked" with nothing under it.

## Decision

A screen has ONE top chrome stack, owned by the screen, the same on the web, Android and iOS.

- **Members.** The top toolbar (with what is in its box: its accessory row, its search field, a pull's stretch), every view that sticks under it (a
  list's pinned row: a feed's tab strip, folded or not), and the views declared as top content (`.floatingContentAnchor()`). Members join and
  leave through the stack (`chrome-stack.ts` on the web, `LocalChromeStack` on Android, the `bloomChromeStack` environment value on iOS), and a
  change of one (a `Collapsible` folding, a tab shown) reaches the stack in the same frame.
- **One state, from live inputs.** Which pinned member is live (the first that is shown: in the tab in front, not folded, not 0 high), how far
  scrolled content lies beneath it (`stuck`, over `STACK_RAMP`, 12) and beneath the toolbar alone (`covered`, over `STACK_EDGE_SCROLL`, 20).
- **What comes from it.** The toolbar's fill and the live member's fill: filled exactly when scrolled content lies beneath, transparent at rest
  (a strip resting at the toolbar's foot has nothing under it, so the toolbar is transparent until the posts go under the strip). The toolbar's
  edge (`covered × (1 − stuck)`), a bar's own hairline (`1 − stuck`: the stack's foot is the strip's line once it is held). The stack's live
  height (the toolbar's foot, plus the live member while it is held), which the floating pill's line, a focused row's place and the floating
  chips' top safe area read. A pull's stretch is part of the toolbar's foot, so the content flows down under it and comes back with it.
- **One derivation.** `chromeStackState` (`runtime/web/src/chrome-stack-model.ts`), Kotlin's `chromeStackState` and Swift's
  `bloomChromeStackState` are the same pure function, held to the same cases (`runtime/conformance/chrome-stack.cases`). On the web the stylesheet
  runs the same ramps on the compositor (view and scroll timelines); the runtime only feeds what CSS cannot know (which member is live, its height).
- **No second source.** The toolbar's own scroll observer, a pinned row's own dock detection and ad hoc chrome measurements are removed; a guard
  test fails a runtime file that reads them again.

## Consequences

- A screen whose strip rests right under the toolbar is transparent at rest (it was opaque at rest before): `existing: changed`, approved by the owner.
- Folding the strip at the top leaves nothing beneath the stack: the toolbar is transparent. Scrolled with the strip folded, the toolbar shows its
  edge, never the opaque fill of a strip that is not there.
- A kept tab behind the one in front never speaks for the screen.
