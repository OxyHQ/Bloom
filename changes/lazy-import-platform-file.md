---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Web: `import lazy` of a view in a file written for one platform (`Shortcuts.web.bloom`), by its module (`from "Shortcuts"`) or as a
  sibling (`from "./Card"`, which found only `Card.bloom` before), loads the module the build writes for it (`Shortcuts.bloom`). It
  named the platform's file, which the web bundle has no module for, so the build failed ("Could not resolve").
