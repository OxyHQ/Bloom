---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: 'import MapOverlays'
---

- BloomUI's `MapOverlays` (`import MapOverlays`), ported from the kit's map chrome in `.bloom` on Bloom's Button and Checkbox:
  `MapControls(axis:align:onLocate:following:onZoomIn:onZoomOut:canZoomIn:canZoomOut:onTiltChange:tilted:content:)` (a column of
  large round outline buttons 8 apart: find me, zoom in over zoom out, tilt, then the app's own) and `MapSearchAreaButton(onPress:
  asYouMove:label:disabled:)` ("Search this area", or the 40 tall "Search as I move the map" pill with its checkbox), for an app to
  stand over `MapView` in its own `ZStack`.
