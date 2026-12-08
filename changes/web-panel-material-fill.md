---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- The page's panel (a `Card(…).pinned()` panel, the chat shell's page, every app's compact page) is the card's colour as the material paints it, from the paint engine and for each colour scope: what it shows (`--bl-panel-body`) is the card's tint over the page's colour through the material's filter (Mention's dark page rgb(23, 52, 78), was the bare card rgb(20, 55, 84)), and what it publishes to a banner or a docked toolbar (`--bl-panel-fill`) is that tint over the page's colour as it is (rgb(14, 44, 69)).
