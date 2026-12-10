---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On Android `IllustrationView(art, size:)` keeps its square in a smaller room (SwiftUI's `.frame`), its top-leading corner where the
  room's is and the rest past its trailing and bottom edges for the parent to clip: it shrank to the room, which scaled the art down and
  moved it, so a story's drawing (a square as tall as the 9:16 frame) was drawn at 0.56 of where the finger went.
