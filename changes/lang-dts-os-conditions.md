---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `bloom-lang-dts` writes the declarations of a file that tests `#if os(…)`, where it failed with
  B0112 because the run names no platform. It builds the file for `web`, `android` and `ios` and
  writes their declarations when they agree, which they do when the branches are inside bodies
  (Mention's AccountInfoScreen and FeedHeader). When the exports differ by platform, it says so
  and fails, since one `.d.bloom.ts` types the module on every platform.
