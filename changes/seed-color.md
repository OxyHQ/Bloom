---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `seedColor(_:)`: a colour given as text (a merchant's brand colour from a server) as `.seed(…)` takes it, `#rrggbb` from
  `#rrggbb`, `#rgb` or either without `#`, none for anything else, so a theme made at run time from a hex colour
  (`.colorPreset(.oxy).seed(seedColor(brand))`) never reaches `.seed` with a colour it refuses.
