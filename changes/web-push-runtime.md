---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
---

- `startServiceWorker`, `serviceWorkerRegistration`, `observeWebPushOpens`, `observeWebPushSubscriptions` and `webPushKey`: the
  page's side of Bloom's service worker for an app with Web Push (`config.vapidPublicKey`). The build's entry registers the worker
  at the app's base; a tapped notification moves the window to its route and reaches `Notifications.onOpen`, one tapped before
  anything observed waiting for the first observer. Nothing runs in an app without the key.
