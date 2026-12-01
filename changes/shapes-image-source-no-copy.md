---
package: '@oxy.so/bloom'
bump: patch
section: Performance
---

- `Shapes.Image` and `Avatar` validate an image source without allocating. Before, each render
  built a key list and a set, and copied the URI with `trim()`. On a Pixel 8a Hermes heap profile
  of the Mention feed, that copy was about 0.6 MB per fling window: avatar URIs are long signed URLs.
