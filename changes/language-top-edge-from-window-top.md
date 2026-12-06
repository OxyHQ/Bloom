---
package: '@oxy.so/bloom-language'
bump: patch
section: Changed
---

- The web top toolbar's blur and gradient now start at the top of the window, behind the status bar and the camera cut-out, wherever the toolbar is at the window's top (a full screen, the compact shell's page), and still end where the row ends. Before, only a toolbar with `.safeArea()` did, and the default was off on the web, so under the cut-out there was a band with no effect. The toolbar's box pads by `--bl-top-inset`: the safe area at the window's top, 0 in a panel that is a gap from the edge (a Deck's panel, a pinned card, the chat shell's docked page), a sheet, a dialog, a popover and a card in the flow, decided from the frame's own gap token, with nothing measured. `.safeArea(false)` opts out and `.safeArea(true)` forces the device's inset (`data-safe-area` is now `on` or `off`). A connection notice above the app now spends the inset, so the toolbar under it no longer adds it a second time.
