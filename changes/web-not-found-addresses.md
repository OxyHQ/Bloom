---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- bloom.json's `web.notFound` lists addresses a route of the app draws that are still no page (Mention's bare `/clips`, which the app sends on to a clip): the web Worker (ADR 0013) answers them 404 with `noindex`, the body still the app. Written as the file routes are (`/clips/[postId]/[mediaIndex]`); `bloom check` names a mistake in it (B0811).
