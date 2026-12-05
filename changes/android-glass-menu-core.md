---
package: '@oxy.so/bloom'
bump: patch
section: Changed
---

- Android: the glass menu's overlay, session, submenus, content and the anchor's own logic (`GlassMenuAnchorCore`) moved
  into `lens-engine`, free of Expo and React Native; `lens-expo`'s `GlassMenuAndroidView` is the bridge over it. No change to
  what React Native draws.
