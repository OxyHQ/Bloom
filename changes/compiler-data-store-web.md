---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A web bundle with a `@Query` or `@Model` view no longer carries SQLite. The standard library's
  `models.ts` required expo-sqlite and BloomData's SQLite persister itself (behind a runtime
  check, which Metro cannot see), so they and expo-sqlite's devtools hook were in the web boot
  chunk (+16.8 KiB on Mention with its `@Query` files). The durable store is now `data-store.ts`
  on Android and iOS and `data-store.web.ts` (none) on the web; its SQL helpers are `data-sql.ts`.
