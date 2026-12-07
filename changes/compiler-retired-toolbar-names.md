---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The names the toolbar rename retired (`.header`, `.footer`, `.headerPlacement`, `.initialHeaderHeight`,
  `.initialFooterHeight`, `Header`, `ChatHeader`, `AiChatHeader`, `AiChatMobileHeader`, `PageFooter`) are B0952
  with the new name as the fix-it, instead of "has no modifier" (B0501) or "cannot find" (B0202), and the call
  is checked as the new name. `bloomc fmt --fix` now applies B0952's fix-its, and `bloomc migrate --from 0.x`
  applies them after the syntax, so a project moves to `.topToolbar(TopToolbar(…))` and `.bottomToolbar(…)` in
  one command (on Mention's 35 `.bloom` files that used them: 37 uses, none left, no new diagnostic).
