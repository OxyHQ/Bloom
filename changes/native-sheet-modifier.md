---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Kotlin: `.sheet(open, { content }, { onDismiss:, title: })` presents Bloom's Dialog from the
  bottom while `open`, as React Native's sheet host does on a phone (its own window, hanging from
  the bottom edge, the title drawn at its top). Given a binding (`.sheet($holding, { … })`,
  Mention's profile links), closing it sets the binding false; `onDismiss` is called then too.
