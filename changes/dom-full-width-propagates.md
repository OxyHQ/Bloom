---
package: '@oxy.so/bloom-language'
bump: minor
section: Fixed
---

- A view that takes the full width (`.frame(width: .full)`, `.frame(maxWidth: .full)`) makes the stacks around it as wide as they are offered, as SwiftUI's and Compose's stacks are, up to a stack with a width of its own. Before, a `.leading` stack on the web hugged its children, so a full child was only as wide as its siblings' text (Mention's profile header: 433 of a 620 column).
