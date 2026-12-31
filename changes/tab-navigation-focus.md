---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: changed
approved: 'the owner, 2026-12-31: preserve the current tab and its controls while navigating to a detail and back'
---

- Returning from a detail inside web `TabContent` restores keyboard focus
  to the control that opened it, without scrolling or taking focus from
  a toolbar or a field outside the page.
- The panel hosting a dock stays still when it opens, so the first tab
  action can start immediately without shifting the bars. Search controls
  in a column share the available dock width.
