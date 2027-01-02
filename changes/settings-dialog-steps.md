---
package: '@oxy.so/bloom'
bump: patch
section: Fixed
---

- Compact settings dialogs return from subpages to the section that opened them. Imperative close callbacks wait until the dialog has left the portal. Web dialogs adapt to touch and window size, keep keyboard focus inside the current step and mirror the rail and chevrons for right-to-left languages.
