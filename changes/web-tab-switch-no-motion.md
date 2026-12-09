---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A tab switch no longer flickers the whole screen on the DOM: `TabContent` shows the tab chosen with no fade or slide. The motion took the whole tab page, the profile's banner, summary and strip a screen draws in each tab included, and faded it in from nothing on every switch; now only the tab's own content changes and the rest stays as it was.
