---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A `BottomBar` tab's `.badge(…)` written from state (an unread count) follows it on the web: the mark comes when the badge does,
  follows its count and goes at none, and the tab's spoken name with it. It was read once, so a badge that was none when the bar was
  built never showed (Mention's Activity count).
