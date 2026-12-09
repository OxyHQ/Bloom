---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- The mark that docks a screen's toolbar with a row its list pins now sits in the flow just before the row's content, not inside the sticky box: a view timeline never sees a sticky box's descendant leave, so its range ran to the end of the list and the toolbar never fused with the tab strip. A list's pinned row is `display: contents` (`data-pinned`) and its content is what sticks. A view pinned with `.sticky` holds itself and docks nothing.
