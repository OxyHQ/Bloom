---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: unchanged
---

- A gallery open during a rotation keeps its selected item, the scroll position below the viewer and the control to return to on close. When a drawer closes at the same time as its column folds, focus follows the same named action within the navigation landmark.
- A group that opts out of both hit testing and accessibility keeps its toolbar controls out of pointer and keyboard navigation until it returns.
- The web runtime delivers a viewport change to responsive views together, avoiding transient focus changes between a sidebar search and its panel.
