---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android draws a stack's `.axis` and a multiline `TextField`, which it reported as not drawn: `VStack` and `HStack` take `axis`, set or turned by a breakpoint's variant (`.when(.lg) { v in v.axis(.horizontal) }`), the same children laid along the other axis with their weights and alignment (the DOM's flex direction); `TextField(…).multiline()` wraps its text over several lines, the field growing from its single-line height with its first line where a single line sits, and Return is a new line unless `.submitLabel` says otherwise. Peable's two-column page and its form fields were the eleven problems its Android check failed on.
