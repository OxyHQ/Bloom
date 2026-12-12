---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Breaking
---

- The language's `Code`, `Pre`, `CodeLines` and `CodeBlock` nodes, which no runtime drew (B0960 on the web, nothing on Android or iOS),
  are gone from the spec, with their own modifiers (`language`, `lineNumbers`, `highlight`, `languageLabel`, `filename`, `diff`,
  `copyable`, `onCopy`) and the `codeLinesSize` set: the names are BloomUI's `Code` module's views (`import Code`), whose options are
  their parameters. The space scale gains 13 and the line heights 23px (the code lines' `md` ramp).
