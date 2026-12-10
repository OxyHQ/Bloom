---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `.flex(2)` (`.flex(share)`): a weight in the view's stack, twice the share of the room left a `.flex(1)` sibling takes, on the DOM (`flex: 2`) and Android (`Modifier.weight(2f)` in a row or column; none outside one, or at 0). The checker takes a number written out or computed beside the flex tokens; a number used to be refused (B0502) and Android reported any `.flex` other than a token as uncovered.
