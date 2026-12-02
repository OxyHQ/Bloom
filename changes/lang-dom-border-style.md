---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM renderer draws `.borderStyle()`: `dashed` and `dotted` restyle the edges `.border()` drew,
  chained before or after it, and no other edge, as react-native-web's zero widths keep them. Mention's
  trend tree draws its dashed "related, not merged" trunk with it. Before, it was B0960.
