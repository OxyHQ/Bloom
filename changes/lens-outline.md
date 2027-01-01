---
package: '@oxy.so/bloom-lens'
bump: patch
section: Changed
---

- Android lens controls draw a single 1dp outline. The renderer skips the outer shadow pass and the diffuse edge lighting. Rebuild the native client to pick up the change.
