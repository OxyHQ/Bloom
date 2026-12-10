---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- BloomUI's `DeckState` saves (and hands `onSave`) only a workspace that changed since it was last saved, loaded or applied: a panel's navigator reporting the history it was restored with, or its scroller the places it was drawn at, no longer saves, so drawing the Deck never writes (Mention's web sent `PUT /deck` on every page load).
