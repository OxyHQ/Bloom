---
package: '@oxy.so/bloom'
bump: patch
section: Performance
---

- Android surfaces over a known solid color use a single color sample for the Lens material. They retain their lighting and pressed shapes while avoiding the intermediate blur image.
