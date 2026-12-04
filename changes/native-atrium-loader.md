---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Atrium's loader on Kotlin (ADR 0005, A2): `so.oxy.bloom.atrium` in the Android runtime fetches a
  project from `bloom run atrium`'s dev server (the manifest, each module by its hash, ETags, the
  long poll) behind the session's token, checks the manifest as the compiler's verifier does
  (format, runtime catalog with "update Atrium", paths that are the hash, sizes) and every module's
  size and SHA-256, downloads only what a save changed, and parses `atrium://` links. Pure Kotlin
  with no network beyond the link's host; held by `scripts/atrium-loader-conformance.sh` against a
  local server (40 checks), which `jvm-programs.sh` runs. No app build includes it yet: the Atrium
  host copies it.
