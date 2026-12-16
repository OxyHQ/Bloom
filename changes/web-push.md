---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- Web Push on the web: an app whose `bloom.json` `config` names its server's VAPID public key (`"vapidPublicKey"`) gets Bloom's
  service worker, written by `bloom build web` and `bloom dev web` as `sw.js` at the base. It shows each push, opens or
  focuses the app at a tapped notification's `data.path` and hands its data to `Notifications.onOpen`, and resubscribes when the
  browser replaces a subscription (`onPushTokenChange`). It replaces any earlier worker of its scope at once and deletes every
  cache of the origin; it keeps no cache and answers no request, so it never serves an app shell. `Notifications.pushToken()` is
  the browser's subscription there once the person allowed notifications. An app without the key gets no worker, as before.
- `PushToken.address` (`PushAddress`): the token by service, `.fcm(token:)` on Android, `.apns(token:)` on iOS and
  `.webPush(WebPushSubscription)` (endpoint, `p256dh`, `auth`) on the web.
