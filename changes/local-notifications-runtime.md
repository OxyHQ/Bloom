---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
---

- `notificationOpened(data, href)`: a notification the page showed itself (a local one, with no service worker) is opened as the
  worker's are: the window moves to its route and its data reaches `Notifications.onOpen`, or waits for the first observer.
