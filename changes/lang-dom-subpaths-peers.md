---
package: '@oxy.so/bloom-language'
bump: minor
section: Compatibility
---

- `react` is an optional peer, and `react-dom` (`>=19.0.0`) a new optional one, used by
  `/dom/react` only. The DOM runtime (`/dom`, `/dom/glyphs`) needs neither. The React path's
  entries still import React, and every app that uses them already has it.
