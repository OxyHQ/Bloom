---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A screen's bottom toolbar that holds its own room (`inset`, `inline`: a composer's bar, a reply bar) no longer lets the content show through it on
  the web: in the document's flow it is sticky over what scrolls, so it is drawn on the surface it sits on, as the original's footer was. And the caret
  of a field or editor in that screen stays above it: typing at the foot of a long text scrolls the content until the caret line clears the bar by 8
  (a text field's caret line measured from a copy of its box), where the browser's own reveal kept it in the window but under the bar (Mention's
  quote composer).
