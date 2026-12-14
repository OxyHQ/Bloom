---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- Web: a screen that left the page before its first frame (its tree unmounted) no longer restores
  its scroll place: the document's scroll is the screen in front's, never a gone screen's.
