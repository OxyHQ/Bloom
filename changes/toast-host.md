---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- `.toastHost()`: a view hosts the toasts raised while it is in front, one pattern on the web, Android and iOS. A thread declares it on the
  screen that holds its composer and a vote's "Thanks for your feedback!" stands above the composer, riding the keyboard with it; a sheet
  declares it on its content and its toasts are drawn in the sheet (on Android a sheet is a window of its own, over the app root's stack).
  Of the hosts in front, the one that came in front last draws; with none the app's root does, as before. The host lays the stack out in
  its own flow (its foot 16 above the bottom toolbar, else `max(inset + 8, 16)` above its foot, the old kit's geometry): a box of no height
  in the bar on the web, `BloomToastHost`'s layout over the room the screen's chrome claims on Android, `.bloomHostsToasts()` over the
  screen bar on SwiftUI. Exactly one host or the root draws at a time, so a toast is never drawn twice. An app that declares no host sees
  what it saw before.
