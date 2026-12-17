---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: 'mapSurface'
---

- The DOM's map (`map.ts`, `MapView`'s externs: `mapSession`, `mapSurface`, `mapOpen`, `mapStyle`, `mapCamera`, `mapAnchor`):
  maplibre-gl 6.21.0 vendored (`vendor/maplibre-gl.min.js`, BSD-3-Clause, `bun run vendor:maplibre`) and its tile worker as text,
  both fetched as chunks of their own the first time a map is drawn, the worker started from a `blob:` URL; the map's rules
  (`bl-map`) kept only on a page that draws one. `MapPriceMarker` and `MapClusterMarker` (`map-markers.ts`): Bloom's map markers,
  a pill with a hairline and no shadow, inverted when active, muted when visited.
