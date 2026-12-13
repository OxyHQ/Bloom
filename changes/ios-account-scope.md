---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- iOS: `AccountScope`, `AccountScoped`, `AccountRetention`, `accountStore`, `AccountLeft`, `HTTPClient.scoped()` and `PerAccount` in the Swift runtime, with the standard library's rules (AccountScope.bloom and AccountViews.bloom, which the web and Android compile): a store per account, kept or made anew, `limit` accounts at most, the account last in front during a cold boot, `forget`, `forgetAll` and `keep(only:)`, and a scoped client that sends nothing once its account left and throws `AccountLeft`, a cancellation. Gemies' and Mention's per-account stores and screens compile for iOS.
