---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Fixed
existing: unchanged
opt-in: 'Notifications.setBadge(_:)'
---

- `Notifications.setBadge(_:)` on Android and iOS: iOS puts the number on the app's icon (`UNUserNotificationCenter.setBadgeCount`),
  and Android puts the count on the app's notifications in the shade (`Notification.number`, posted again without sound), which the
  launcher draws through their channel's badge as a dot or a number; a notification the app shows while in front takes the server's
  count (FCM's `notification_count`). No launcher's private broadcast (`ShortcutBadger`): Android has no badge without a notification,
  and it goes only with them. Before, both did nothing.
