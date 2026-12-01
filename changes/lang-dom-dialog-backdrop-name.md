---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- The DOM runtime names a dialog's backdrop as Bloom's web Dialog does: "Dismiss <label>" from its
  `.label`, else "Dismiss dialog". Before, it fell back to the header's title, and to "Dismiss".
