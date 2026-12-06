---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- DOM: a menu (and a context menu, and a select's list) no longer stops what is under it from scrolling. The anchored surface laid a transparent `position: fixed; inset: 0` layer over the page to catch the press outside, and that layer took the wheel and the touch away from a scroller that is a panel's column (the Deck's, the compact shell's): with a menu open the feed would not scroll. Nothing is laid over the page now (as `FloatingPanel`'s non-modal path does it): a press outside, a `pointerdown` in the capture phase on the document, closes the innermost surface and its click goes no further, Escape and Tab are unchanged, and the panel stays attached to its anchor, placed again once a frame while anything scrolls (never closed by a scroll). Dialogs and sheets stay modal: the page under them is inert and locked.
