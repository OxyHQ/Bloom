---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `LinearGradient(colors:startPoint:endPoint:)` / `LinearGradient(stops:startPoint:endPoint:)` are
  checked in SwiftUI's labels and order. The colours are colour tokens and the points are unit
  points (the `anchor` tokens), each written in the list. A stop is
  `Gradient.Stop(color:location:)` or `.init(color:location:)`, written as the runtime's
  `{ color, location }` (B0207, B0502). `.clear` is a colour token, the transparent colour.
- A chain whose arguments are tokens written by their Swift names (`.black.opacity(0.6)`) is a
  static chain, hoisted as a module constant, as the embedded pass hoists it.
- Kotlin: `LinearGradient` draws `Brush.linearGradient` between its points' offsets. Its colours
  are the runtime's `Colors`, each stop is a `GradientStop(color, location)`, and the points are
  `Anchor`s.
