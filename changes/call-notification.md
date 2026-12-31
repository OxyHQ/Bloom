---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: 'CallNotification.show'
---

- `CallNotification` adds a silent local Android notification for an app-owned call with
  a system timer, a return action and a hang-up action. The app decides when to ask for
  permission. `show` returns `none` if notifications are unavailable or denied. On the web
  and iOS the app keeps its own in-app controls.
