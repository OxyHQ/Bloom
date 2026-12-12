---
package: '@oxy.so/bloom-language'
bump: patch
section: Performance
---

- Web: the bar's title of a `.titleDisplay(.large)` toolbar fades in on a view timeline of the large title (CSS, on the compositor):
  no scroll listener measures both boxes on every scroll any more. A browser without view timelines (Firefox) keeps the listener.
