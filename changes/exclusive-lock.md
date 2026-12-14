---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
---

- `withExclusiveLock(name) { … }` (Concurrency): runs work while the app holds a named lock alone, across every tab and window
  of a web origin (the browser's Web Locks) and across the app's process on Android, so state that an origin's tabs share
  (a chat device's keys and their state) has one writer at a time.
