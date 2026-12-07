---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- BloomGO's loader on Kotlin (ADR 0005, A2): `so.oxy.bloom.go` in the Android runtime fetches a
  project from `bloom run go`'s dev server (the manifest, each module by its hash, ETags, the
  long poll) behind the session's token, checks the manifest as the compiler's verifier does
  (format, runtime catalog with "update BloomGO", paths that are the hash, sizes) and every module's
  size and SHA-256, downloads only what a save changed, and parses `bloomgo://` links. Pure Kotlin
  with no network beyond the link's host; held by `scripts/bloomgo-loader-conformance.sh` against a
  local server, which `jvm-programs.sh` runs. No app build includes it yet: the BloomGO
  host copies it.
- `BloomGoLoader` can name its device (`BloomGoDevice(name, platform)`) in every poll, which is what
  `bloom run go`'s terminal shows as the connected phone; without one the poll carries neither.
