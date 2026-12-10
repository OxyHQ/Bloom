---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `RadioIndicator(selected)` (`@oxy.so/bloom-language/settings`, the kit's `radio-indicator`), drawn on the DOM and on Android: the round mark of one choice among several, 16 across (`.size`: 14 for `sm`, 20 for `lg`), the surface on the material in a border hairline with the button shadow, or the accent's gradient (500 to 600) with its inset edge, its white top highlight and a dot in the preset's readable ink; select and deselect cross-fade the two in 200 ms and the dot grows and fades with them. A picture inside the control that chooses it. It replaces BloomUI's pure-Bloom `RadioIndicator(selected:)` of the same release, which drew a flat disc.
