---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- DOM: a screen's `colorPreset`/`seed`, outside a Deck, now reaches the whole shell. The claim was laid on the page (its background) but not on the
  app's root view, which holds the shell's own scope (`.colorPreset(.blue)` on the app) and hid the page's colour from the sidebar, the bars, the
  buttons and the right rail: a profile in `amethyst-current` showed a lavender page around blue controls. It ends with the screen as before.
