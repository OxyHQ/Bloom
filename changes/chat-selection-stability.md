---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: unchanged
---

- Message selection preserves the bubble's line breaks and row height. Android and web distinguish a resting
  hold from an edge drag and keep following a range through the side gutter. Escape on the web restores the
  previous selection during a drag. `MessageReaction(selecting:)` keeps the bubble as the single focus stop.
