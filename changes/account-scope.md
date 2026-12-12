---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `AccountScope` in the standard library: the account an app shows now (its account says who, `follow`), and what belongs to it.
  `AccountScoped { account in Store() }` keeps one copy of a viewer's store per account (`.kept`, restored when the person switches
  back, or `.whileInFront`), forgotten when the account signs out of the device (`forget`, `keep(only:)`, `forgetAll`);
  `accountStore(name, account)` is a key-value store of one account; `PerAccount { RouteScreen(route:) }` draws a screen for the
  account in front and makes it again for another; `HTTPClient.scoped()` binds a client to the account in front, and a request it
  would send once another is in front is not sent and throws `AccountLeft.error(account)`, a cancellation (`isCancelled`).
