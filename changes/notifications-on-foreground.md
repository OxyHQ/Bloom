---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '`Notifications.onForeground`'
---

- `Notifications.onForeground { data in … }` (`Notifications.bloom`): decides whether a push that arrives while the app is in
  front is shown, like Expo's `setNotificationHandler`. Each call gets the push's data before anything is shown. The push is
  shown unless one answers `false`, and every call is asked (one may note the message as announced). A push that arrives while the
  app is not in front is still the system's, and its tap still reaches `onOpen`. On Android, FCM hands a push in front to the
  app's service, which now asks these on the main thread first. The web's service worker shows every push, as before. Without a
  call nothing changes: every push in front is shown.
