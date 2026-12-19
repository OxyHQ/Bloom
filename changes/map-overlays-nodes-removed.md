---
package: '@oxy.so/bloom-language'
bump: minor
section: Compatibility
existing: unchanged
---

- The spec's `MapControls` and `MapSearchAreaButton` nodes are gone, with the `mapControlsAlign` tokens and the `.tilted()` modifier
  only they took: no renderer drew them (the DOM stopped at B0960, Compose and SwiftUI had none). They are BloomUI's now,
  `import MapOverlays`, drawn on every platform.
