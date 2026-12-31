---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: changed
approved: 'the owner, 2026-12-31: make shared panels fill the screen consistently when opening a conversation'
---

- A full-height web panel inside navigation fills the viewport, even on
  first opening an empty conversation. Returning to a scrolling page
  releases the height of a panel kept in the background.
- A helper that chooses between views with a simple switch or an early
  return keeps its current view when the data changes within the same
  case. Sending a message can now keep the same editor and keyboard.
- Android web keyboards can mark a word in a restored draft. After an
  explicit send, the editor follows the app's clear even if the keyboard
  keeps composing. An unsuccessful send leaves the draft in place.
