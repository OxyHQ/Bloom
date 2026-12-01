---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `bloom build web --renderer dom --layout Module/Shell --view Module/Page` draws the page in its
  shell view (`mountShell`); `--layout` without `--view` is an error that names both. The DOM
  renderer takes `AppLayout`, `Panel` and their modifiers, and `.expandedPanel`; a panel's own
  (`.width`, `.sticky`, `.footer`…) on any other node stays B0960.
