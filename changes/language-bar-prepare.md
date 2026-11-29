---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The shell's bottom bar runs a destination's `prepare` on press-in (Bloom's
  `AppDestination.prepare`), only when one of its pages prepares; with a Bloom that has no
  `prepareDestination` it arms nothing.
