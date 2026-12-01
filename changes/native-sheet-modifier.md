---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Kotlin: `.sheet(open, { content }, { onDismiss:, title: })` presents Bloom's sheet (`BloomSheet`,
  its own window) while `open`. Given a binding (`.sheet($holding, { … })`, Mention's profile
  links), closing the sheet sets it false; `onDismiss` is called then too, and `title` names it.
