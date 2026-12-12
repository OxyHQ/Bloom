---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `.onFocusChange { focused in … }` (SwiftUI's): whether the keyboard's or the D-pad's focus is in the view, on it or inside it, each
  time that changes, on Android (`hasFocus`), the web (`focusin`, `focusout`) and SwiftUI.
- BloomUI's `TVShell` ([TV](docs/tv.mdx) §5, §6): `TVShell`, the TV's page with a narrow rail at its leading edge (the account at the top,
  then the destinations as the sidebar's `SidebarNavItem`s, Bloom's Buttons) that widens to their names while the D-pad's focus is in
  it, the rail and the page each a focus section; and `TVSignIn`, the device sign-in: the QR a phone scans, the address to open and the
  short code to type, skeletons until the code is there.
