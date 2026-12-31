---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '`QuerySpec<T>` and `QueryRetry` on iOS'
---

- Hosts on iOS can now define and share a `QuerySpec<T>` with its key, enabled flag, freshness and retention times,
  retry and persistence options, and a typed asynchronous read that accepts a `TaskSignal`. Creating a descriptor
  starts no request. Keyed query observation and imperative cache fetching remain unsupported on iOS.
