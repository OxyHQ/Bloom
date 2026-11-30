---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The DOM renderer's React interop, for moving an app's web to it screen by screen. It is a
  temporary bridge and goes with the app's React shell.
  - A view's TS hooks (`let user = useAuth()`) compile to `View$hooks`, which `BloomDomHost` runs
    in its render; the view reads their result as a signal.
  - A TS component in a DOM view (`$react`) is drawn by the host through a portal, so the app's
    providers reach it. Its props are read again when what they read changes, and a Bloom view
    given to it is a DOM slot.
  - A hook whose argument reads the view's `@State` is B0961.
