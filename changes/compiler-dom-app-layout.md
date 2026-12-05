---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Fixed
---

- `Image("name")` draws the picture the app packs under that name (`App(resources:)`), served from `resources/<file name>`.
- The DOM's page fills the window when the app's root is a ZStack of the shell and what floats over it, and the shell fills the stack.
- A composer takes its column's width, a badge in a `VStack(alignment: .center)` is centred, and a stack laid over another view
  takes no touch where it holds nothing (a full-size band no longer blocks the screen under it).
