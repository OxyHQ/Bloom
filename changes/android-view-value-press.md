---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- Android: a view value takes `.onPress`, `.role`, `.label` and `.glassID` as a node does (`content.glassID(id, scope).role(.button).label(name).onPress { … }`, BloomSocial's `StoryTileButton`): its press, role and label on the box around it, read as one element, inside the glass source a presentation unfolds from. The Kotlin backend refused the first three, and `.glassID` named a modifier the runtime does not have.
