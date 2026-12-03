---
package: '@oxy.so/bloom-data'
bump: minor
section: Added
---

- `QueryCache.updateWhere(where, change)`: changes the value of every key `where` takes that holds
  one. `undefined` from `change` leaves that key alone, and a paged key is skipped. In an
  `optimistic` change it is recorded per key, so a rollback restores them all. With a client
  installed, the client's matching keys that hold a value are taken in first, so a rollback
  restores them in both caches.
