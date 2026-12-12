---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android: what a top toolbar measures below its band (a stacked title, a page's tabs in `.accessory { … }`) is the content's room in the
  frame it first appears in. The room was told after layout (`onSizeChanged`) and reached the content a frame later, so a conversation's
  first line and a page under its tabs moved once after their first frame. The screen now measures its toolbar before its content, the
  toolbar writes the room as it is measured, and lists and scrolls read it as they are laid out (`ChromeInsets.topReserve`), as the
  bottom toolbar's room already was. Held by `native_first_frame_layout.rs` and the Robolectric `FirstFrameLayoutTest`.
