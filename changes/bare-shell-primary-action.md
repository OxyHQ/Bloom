---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: changed
approved: "coordinator, 2026-12-20: a bug fix that draws what apps already declared, a bare shell's ScreenPrimaryAction and footer; no app in the ecosystem uses that shape today (AppShell with no sidebar, no context, not framed)"
---

- A shell of the screen alone (`AppShell` with no sidebar, no context and not framed) draws a screen's `ScreenPrimaryAction` at the main
  panel's foot, and the shell's footer, as every other shape of the shell does; it drew the screen bare and dropped both. With neither,
  the screen is drawn bare as before. `shellDrawsBareFoot(action:footer:)` is the rule.
