---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: changed
approved: "Homiio's lead, 2026-12-19: a shell of the screen alone must not drop a screen's primary action; any app of that shape lost its FAB"
---

- A shell of the screen alone (`AppShell` with no sidebar, no context and not framed) draws a screen's `ScreenPrimaryAction` at the main
  panel's foot, and the shell's footer, as every other shape of the shell does; it drew the screen bare and dropped both. With neither,
  the screen is drawn bare as before. `shellDrawsBareFoot(action:footer:)` is the rule.
