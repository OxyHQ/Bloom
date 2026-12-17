---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: 'QueryCache.shared.configure(pausesOffline: true)'
---

- Keyed queries can wait for the network: with `QueryCache.shared.configure(pausesOffline: true)` a read due while the device is
  offline waits instead of failing, its `QueryState`/`PagedQueryState` saying `isPaused` (and not `isFetching`) until the device
  is back online (react-query's `networkMode: 'online'`, `fetchStatus: 'paused'`). On the web and Android (which then follows
  the default network); off by default, `isPaused` is never set without it. For Inbosh's "waiting for a connection" notices.
