---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `AppLayout { content }`: a shell's builder is its one page; none, several or a `for` is B0507.
  `Panel(.main)` names a panel by its id's token (`panelId`), never a string (B0502 with the
  token as its fix): a node's token argument is checked as a modifier's. On Kotlin, `AppLayout`
  outside an island is reported as the app's shell, the native host's (ADR 0004).
