---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `.onFocusChange { focused in … }` (SwiftUI's): whether the keyboard's or the D-pad's focus is in the view, on it or inside it, each
  time that changes, on Android (`hasFocus`), the web (`focusin`, `focusout`) and SwiftUI.
- BloomUI's `TVShell` ([TV](docs/tv.mdx) §5, §6): `TVShell`, the TV's page with a narrow rail at its leading edge (the account at the top,
  then the destinations as the sidebar's `SidebarNavItem`s, Bloom's Buttons, and the app's own at its foot) that opens over the page as
  a drawer with their names while the D-pad's focus is in it, the page dimmed under it; the rail and the page each a focus section.
