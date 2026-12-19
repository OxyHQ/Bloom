---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '.replacesRootToolbarLeading(_:_:)'
---

- `.replacesRootToolbarLeading(active) { view }`: while `active`, the root screens inside lead their top toolbar with the view in place of
  the shell's control (`.rootToolbarLeading`, `AppShell(menuButton: true)`'s and `SidebarMenuButton`'s menu button); once it is false the
  shell's is there again, as it was. A state with its own way out (a selection's close, the welcome's close) takes the menu button's place
  for as long as it lasts, through the environment, never both and never rebuilt by the app. The DOM and Android draw it (Compose reads
  the control around where the value is provided); iOS draws no shell's control yet.
