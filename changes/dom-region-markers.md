---
package: '@oxy.so/bloom-language'
bump: patch
section: Performance
---

- On the DOM a region (a branch, a list) that follows another region's end shares it as its start, and a list's row that is one element has no markers: Mention's feed carries 934 empty marker texts where it had 1,305, and 449 fewer nodes.
