---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A screen's colour in a dialog (`.colorPreset(…)`, `.seed(…)` on a dialog's screen) colours its dialog, its panel's material and its bar with it, as the kit's `DialogFrame` `colorPreset` did, and the page behind keeps its own: it coloured only the screen's content, the panel in the page's colour, or the whole page.
