---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- `bloom migrate`: an import from a TS module of the app that is a facade over a `.bloom` port
  (it reads the port, as `utils/formatNumber.ts` reads `Sources/MentionCore/CompactNumber.bloom`)
  is read from the port when the port declares every name imported, or from the port's module
  when the port is a file of one (`import MentionCore`). The TS stays the facade its TS importers
  read.
