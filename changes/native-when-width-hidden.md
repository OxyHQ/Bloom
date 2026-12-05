---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Android draws `.when(.lg) { v in … }` (a breakpoint is the window's width in dp, `Environment.windowWidthDp`, the
  web's min-width at the same rung) and `.hidden()`, on a node and on a view value: a view's `.hidden()` and the
  `v.hidden()` / `v.hidden(false)` of its variants are one `.bloomHidden(…)`, the last that holds deciding. A
  scheme or a state is still reported.
- BloomUI's `AppShell` (`packages/bloom-ui`, [ADR 0006](docs/adr/0006-app-shell.md)): one shell in `.bloom` for the
  DOM and Android, `.docked` and `.centered`, whose bottom bar exists only below `lg`.
