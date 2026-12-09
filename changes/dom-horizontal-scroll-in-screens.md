---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A row that scrolls across inside a screen (`ScrollArea` with `.axis(.horizontal)`: a post's attachments, a row of chips) scrolls again: the rule that puts a screen's lists in the flow of whatever scrolls the screen (`overflow: visible`) now leaves horizontal scroll areas their own scroll.
