---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A closure typed by a TS interface's member (`Foreign<"NonNullable<SettingsProps['onUpdated']>">`,
  `P['k']` of an interface in scope or imported as a type) takes its parameters' types from that
  member's function type, where they were unknown (`_` has no member `id`).
