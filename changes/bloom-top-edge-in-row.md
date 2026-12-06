---
package: '@oxy.so/bloom'
bump: patch
section: Changed
---

- `ReadingEdges.set` takes an optional profile (`positions`, `covered`) for the top band, so the reading content can come back on the same curve as the blur strip over it. The shared progressive-edge tokens gain the top edge's own smoothstep (`PROGRESSIVE_TOP_EDGE_STOPS`, no tail); the bottom edge's stops are untouched.
