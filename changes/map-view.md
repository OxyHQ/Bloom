---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: 'MapView(style:)'
---

- `MapView` (`stdlib/Bloom/Map.bloom`, [maps](docs/maps.mdx)): a map from any MapLibre style's URL, with markers given as data
  (`MapMarker`), `selectedId`, an `onMarkerPress`, optional clustering (`MapClustering`, `MapCluster`, a press zooms in to it) and
  the app's own marker view (`marker:` gets a `MapMarkerItem` and the press to call); a camera that opens on `camera` or `initial`
  and follows `camera` by value (`MapCamera.center`/`.bounds`), a `MapController` for the app's own presses (`fitBounds`,
  `move(to:zoom:)`, `zoom(by:)`), `onCameraChanged` with the centre, zoom, box on screen, whether it settled and who moved it
  (`MapMoveSource.user`/`.app`), `onPress` with the coordinate, and an `overlay` at `overlayAlignment` for a credit or a mark. The
  web draws it (maplibre-gl, loaded only when a map is drawn), Android too (MapLibre Native, linked into an app that uses it
  only); iOS does not draw it yet (`TODO(ios-map)`).
- The DOM and Android draw `MapPriceMarker` (`.style`, `.size`) and `MapClusterMarker` (`.style`), which were in the spec only.
