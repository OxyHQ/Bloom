---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- iOS: `QueryCache` (`get`, `set`, `update`, `update(where:)`, `remove`, `pending`) and Data.bloom's `Mutation` in the Swift runtime, with the web's and Android's rules: `optimistic:` edits the cache at once and is undone when the call throws, `reconcile:` puts the server's answer in its place, `rollback:` decides what a failure leaves, `isPending` and `error` follow each call, `success:` and `failure:` are toasts, and `Mutation.make` keeps the `@Model` stores' layer. The keyed readers (`@Query` of a key, paged queries, invalidation) stay the web's and Android's for now.
