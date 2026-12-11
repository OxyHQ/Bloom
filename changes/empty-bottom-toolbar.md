---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A screen's bottom toolbar whose view draws nothing (`.bottomToolbar(Group { if signedIn { ReplyBar() } })`) holds no room on the
  web: it kept its 12 of foot padding under an empty bar.
