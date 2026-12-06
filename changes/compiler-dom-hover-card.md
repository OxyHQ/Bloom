---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `--renderer dom` draws `HoverCard`, `UserHoverCard` and `ActivityHeatmap`: the trigger is built with the page and the card is one function the runtime calls when the
  card opens (under the chain's environment), so a feed of posts builds no cards. Kotlin and Swift draw the trigger alone, never composing the card, with
  the node's own modifiers saying nothing there (`tests/golden/hover_card_trigger.bloom`); any other modifier on a `HoverCard` is a problem on Kotlin.
