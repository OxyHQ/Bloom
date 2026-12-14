---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `@Environment(\.scrollToTop)`: `scrollToTop()` takes the screen the view is in back to its very top, animated, its header and the
  tabs in it above the first row back in sight (a scroll position request stops under the header), and does nothing at the top. It is
  the one request the tab pressed again makes before its reselect: the web's `Navigator.scrollToTop()`, Android's
  `TabScrollTargets.toTop()` (the page's list is now the first in sight, so a tab `TabContent` keeps out of sight is not scrolled in
  place of the one shown), iOS's `BloomScrollTargets.toTop()`. iOS now answers the tab pressed again as the web and Android do (it
  pops what was pushed on its page, else goes to the top, else runs `.onReselect`), and its status-bar tap is the system's own, to
  the same top.
