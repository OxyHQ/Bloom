---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- `TabContent` (`_tabs.bloom`) keeps each tab's page once drawn (`keepAlive`): another tab covers it, and choosing it again (its strip, Back, Forward) shows it as it was left, nothing drawn or read again, no `.task` run again, no skeleton; `.onScreenFocus` in it runs each time it is the tab shown. The views the screen hands every tab (a profile's summary and strip) are one node the tab shown holds, given back to a kept tab where they were, so the strip is never built again and its indicator glides from the tab before.
- A tab change is Material's shared axis X on the DOM (`tab-transition.ts`): the tab leaving fades out moving toward the side of the next one (90 ms, emphasized accelerate), then the next fades in from that side (30 px, 210 ms, emphasized decelerate), one tab in the layout at a time (no overlap, no layout shift), transforms and opacity only, a new choice stopping what runs; a short fade under reduced motion. While the head is in sight the page stays where it is for every tab; under a pinned strip a tab opens at the strip, and a kept tab where it was left.
- Android: the tab coming fades in over the one it replaces (300 ms, emphasized), which stays drawn under it until covered, so a header both draw does not move or dim.
