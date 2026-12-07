---
package: '@oxy.so/bloom-language'
bump: minor
section: Fixed
---

- The DOM's `Image.onLoad` hands its closure the picture's own size, `{ width, height }` (the `<img>`'s `naturalWidth` and `naturalHeight`, again for each source it loads), as the spec's `ImageLoadHandler` says; it called it with nothing. A picture with no size of its own is laid out at its own proportions with `.aspectRatio` from a state the closure writes. A picture with no intrinsic size (an SVG without one) reports nothing, and `.onLoad(undefined)` no longer throws on load.
