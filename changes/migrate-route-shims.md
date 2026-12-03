---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloom migrate --write` keeps a route's file under an app's `app/` (the nearest ancestor named
  `app` beside a `Package.bloom`) as the one line Expo Router finds,
  `export { default } from './<name>.bloom';`, instead of deleting it: Expo Router discovers
  `.[tj]sx?` files only, so a written route stayed on the web app. A platform's file keeps its
  suffix (`deck.web.tsx` re-exports `deck.web.bloom`); a test under `app/**/__tests__` is no route.
