---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '`NotificationBell`, `NotificationCenter` (`import NotificationCenter`)'
---

- BloomUI's `NotificationCenter` module, the kit's notification centre and bell ported from their code, drawn on the web, Android and
  iOS from one `.bloom` source: `NotificationBell(items:unreadCount:onAction:onMarkAllRead:)`, a plain icon Button with the unread
  count on its corner (`.badge`, `99+`) and the centre in a popover under it, 440 wide; `NotificationCenter(items:onAction:onMarkAllRead:)`,
  the unread line and "Mark all read", tabs (All, Mentions, System with their counts) and each `NotificationItem` as a row (its
  status disc or person, title, description, time, unread dot, actions), read state kept here as well as told to the app.
