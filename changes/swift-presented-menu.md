---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- On Apple platforms, `Menu(...).presented($open)` opens a Bloom menu at its trigger. Both the trigger
  and the binding can open it. Dismissing it or choosing a row updates the binding. Disabled rows and
  `.keepOpen()` keep the menu open. Unbound menus still use the system menu.
