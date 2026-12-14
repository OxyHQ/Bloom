---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- On the web an empty accessory row (a `BottomBar` with no `.accessory`) takes no room again: the dock's accessory rule outweighed
  `.bl-bottom-accessory:empty`, so the empty row took a whole line's basis and squeezed the tab island to nothing (Mention's phone bar in
  production showed two tabs cut off at the window's edge).
