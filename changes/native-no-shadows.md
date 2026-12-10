---
package: '@oxy.so/bloom-language'
bump: patch
section: Changed
---

- Android's surfaces draw no shadow the app did not ask for (ADR 0015, the owner's call): a raised card and the AI chat's message bubble
  are set off by the theme's hairline, a toast by its own border, and the anchored menu and the popover cast none
  (`Modifier.bloomElevation` is gone). `no_shadows.rs` reads the Android and iOS runtimes' sources and fails on any Compose or SwiftUI
  shadow; a text's own `.textShadow(…)` stays.
