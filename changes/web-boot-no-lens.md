---
package: '@oxy.so/bloom'
bump: patch
section: Performance
---
- On the web, an app's first load no longer carries Android's lens (the native Lens menus, their
  base and the lens surface paint) or the native drawer's idle reveal. Buttons, surfaces (Badge,
  Dialog) and AppShell reached them through code that only runs on Android, so every web boot
  bundled them. They now live in `.native` files, and the web files have no lens. Native Lens
  menus and the native surface paint are unchanged. Mention's web boot drops by 4.6 KB gz
  (2,043,507 to 2,038,909). APIs are unchanged.
