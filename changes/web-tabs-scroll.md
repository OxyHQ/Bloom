---
package: '@oxy.so/bloom-language'
bump: minor
section: Fixed
---

- On the DOM, a `Tabs` strip with more tabs than the room scrolls along itself (no scrollbar) instead of overflowing its card; the line under an `.underline` strip is inside its box, so the selected tab's mark is not clipped.
