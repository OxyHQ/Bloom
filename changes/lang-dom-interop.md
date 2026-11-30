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
  - A view with TS hooks drawn by another view goes through the host too (`$hooked`), so its hooks
    run; another module's does, through `$dom(View)`. It is a React island of its own: the app's
    providers reach it, the DOM environment above it does not.
  - A `View?` given to a TS component is `null` to React, or a slot holding its node
    (`$optionalSlot`), never a raw DOM element.
  - A hook whose argument reads the view's `@State` is B0961, and so is a TS hook or a TS component
    on a page without React (`bloom build web --renderer dom`), where nothing could run it.
  - A portal's new props render that component alone, never the host, so a component whose props
    read a hook's result settles.
