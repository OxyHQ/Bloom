---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: 'Notifications.schedule(title:body:data:trigger:)'
---

- Local notifications in `Notifications`: `schedule(title:body:data:trigger:)` shows one of the app's own at once (`.now`), at a
  date (`.at`), after a while (`.after`) or every so often (`.every`, a minute at least) and gives its id; `scheduled()` lists those
  still to come (`ScheduledNotification`: id, title, body, data, next date, repeat), and `cancel(_:)` and `cancelAll()` cancel them.
  A tap reaches `onOpen` with its data. Android sets them as the system's alarms, exact where the system lets the app (no
  `SCHEDULE_EXACT_ALARM` asked for; from Android 12 an hour late at most), kept in the app's storage and set again at boot (a
  receiver enabled only while one is scheduled) and when the app starts after a force-stop. The web shows one due now through the
  Notifications API and schedules none for later (`none`); iOS schedules none yet. An app using `Notifications` now declares
  `RECEIVE_BOOT_COMPLETED` and the two receivers on Android; nothing runs until it schedules one.
