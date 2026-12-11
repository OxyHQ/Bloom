---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Notifications` in the standard library: push notifications. `Notifications.pushToken() async -> PushToken?` (`value` and its
  `service`, `.fcm`, `.apns` or `.webpush`), `onPushTokenChange { token in … }` for each new token, `onOpen { data in … }` with the
  data of each notification the person taps (the one that started the app too, kept for the first observer), and `setBadge(_:)`.
  Android runs Firebase Cloud Messaging (`com.google.firebase:firebase-messaging`, linked only into an app that names the module,
  which also declares POST_NOTIFICATIONS, FCM's service, the `default` channel and the monochrome icon as the small icon); a
  notification that arrives while the app is in front is shown as FCM shows the others. The web has no token yet and sets the
  icon's number with the Badging API; iOS has none yet.
- `app.googleServices` in `bloom.json`: Android's `google-services.json`. The build writes the client of the app's id (and of
  `<id>.dev` for a development build) as the resources Firebase starts from, with no Google services plugin: a file that is not
  there, or has no client for the id, builds the app without Firebase, and it has no push token.
