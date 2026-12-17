---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: 'MapView(leadingOverlay:)'
---

- `MapView(leadingOverlay:)`: a second view over the map, at its bottom leading corner across from `overlay`, whatever
  `overlayAlignment` says: a provider's mark beside its credit (GoWay draws both on every map). It is a layer of the map's stack
  that takes no press outside its view.
