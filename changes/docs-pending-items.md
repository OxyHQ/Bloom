---
package: '@oxy.so/bloom-language'
bump: patch
section: Documented
---

- The toolchain's `bloom.json` table lists every key of `web`: `notFound`, `security` (its sources, `sensitive`, `webAssembly`,
  `trustedTypes`, `embeds` and `routes` with `appSources`) and `pages`, beside `documents` and `redirects`.
- The spec's first example is written in today's Bloom (it was 0.x: `pub view`, `fn`, `match`, `${}`, react-i18next) and checks
  clean on the web, Android and iOS; `Deferred` is said as the DOM, Android and iOS draw it (no React; its modifiers on every
  runtime; `Deferred(after:)` not on the DOM yet), and `String(localized:locale:)` is shown in the locale it gives.
- The modifiers and tokens references no longer claim a generator; the index links MediaParts, whose page gains `MediaCard`'s
  `preview`.
