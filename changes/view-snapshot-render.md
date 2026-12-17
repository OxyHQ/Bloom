---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: "`ViewSnapshot.render(_:width:height:)`"
---

- `ViewSnapshot.render(content, width:, height:)`: a view that is nowhere on screen (a gemie's avatar for its bot's photo) drawn as a
  PNG of `width` × `height` pixels, laid out in a frame of that many points and centred, in the app's theme, once its pictures and
  fonts are in and it has drawn nothing new for a moment (2 s at most). Android composes it in a host at the app's root that takes
  no room and records it without drawing it on screen (`BloomSnapshotHost`, only in an app that uses `MediaRender`); iOS renders it
  with `ImageRenderer` in the theme the root keeps (`bloomSnapshotHost()`); the web mounts it in a frame the page never shows and
  draws it as `ViewSnapshot.image` does. A JPEG of it is `ImageManipulator.manipulate(photo.url, format: .jpeg)` (white where it
  was clear), its bytes `FileBytes.read`.
