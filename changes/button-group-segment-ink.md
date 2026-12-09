---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A button in a `ButtonGroup` is drawn in the group's ink (the text colour) with no body of its own whatever its style and tone,
  as Android's segment is: a Button with no style of its own drew the solid palette's white ink on the group's glass (Mention's
  Share and Save faded to nothing), and the video controls' segments drew in the accent instead of white.
