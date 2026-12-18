---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- Android compiles an app's public type named as a runtime class (Inbox's `ComposerAttachment` beside the runtime's
  `so.oxy.bloom.ui.ComposerAttachment`, renamed in Inbox#401 to get past kotlinc). Another module's file star-imported both
  packages and kotlinc called the name unresolved; the app's type is now imported there by its name, and the runtime's classes the
  backend writes for a composer's files and suggestions are written by their full names. `scripts/compile-goldens.sh` now also
  compiles golden packages of several modules (`tests/golden-packages`), this case the first.
