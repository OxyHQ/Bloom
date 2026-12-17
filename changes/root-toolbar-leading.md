---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: 'AppShell(menuButton: true) (or .rootToolbarLeading { … } on what a shell holds)'
---

- The shell puts the sidebar's menu button on its root screens: `AppShell(menuButton: true, menuLabel:)` gives every root screen of its main
  panel (a top toolbar that shows no Back: the stack's root, a tab's page, a screen with `.navigationBarBackButtonHidden()`) the
  `SidebarMenuButton` first in its row, where a pushed screen has Back, opening `drawerOpen`; a pushed screen, a sheet, a dialog, a section's
  and a media's toolbar have none. It is drawn while the sidebar is a drawer (below `md` under `.reveal`, below `lg` under `.overlay`): a
  `.when` variant, a media query on the web and the window's width on Android. Apps stop placing a menu button by hand. Off by default.
- `.rootToolbarLeading { view }` (the language, the environment): what leads the top toolbar of every root screen drawn inside, each toolbar
  building its own; `none` takes it away within. The DOM provides it as `environmentValues.rootToolbarLeading`, Kotlin as
  `LocalRootToolbarLeading`; on iOS (paused) it is accepted and not drawn yet. An app that draws `AiChatShell` itself puts it on its content.
- `SidebarMenuButton(state:label:onPress:drawer:)`: `state` is optional, `onPress` opens another drawer (a shell's binding), and
  `drawer: .belowLg` (`SidebarDrawerReach`) draws it up to `lg` for an overlay drawer; `SidebarMenuButton(state:label:)` is as before.
