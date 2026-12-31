---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- Standalone Android apps that take photos or record voice notes link the
  file cleanup and text encoding routines used by `PickedDocument` and `FileWriter`.
  Importing the shutter from a package that also contains a voice recorder no longer
  adds the unused recorder’s microphone permission. Native apps keep dependencies
  reached through overloads, registrations and platform variants. Camera states
  such as `.starting` no longer enable background audio on iOS.
