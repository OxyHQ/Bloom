---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `bloom-lang-dts` writes no `Name.d.ts` for a platform split under the app's routes (`app/` or
  `src/app/` under `--root`): Expo Router took `you.d.ts` for the route `/you.d`, and nothing imports
  a route by its bare path. A split file it wrote there before is removed; `you.d.bloom.ts` is
  still written.
