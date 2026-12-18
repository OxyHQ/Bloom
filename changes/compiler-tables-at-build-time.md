---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
existing: unchanged
---

- The compiler's tables from the spec (its names, the token parameters its tests probe, the Swift token names and the Swift
  backend's node table) are written at build time by the crates' build scripts, with Node or Bun, and no longer committed:
  building the compiler from source needs one of them on PATH. Every pull request that touched the spec conflicted with
  every other one in the committed tables.
