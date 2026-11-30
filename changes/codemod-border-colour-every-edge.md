---
package: '@oxy.so/bloom-language-codemod'
bump: minor
section: Added
---

- Maps a style's `borderColor` read from the theme beside edge widths with no colour of their own (`borderLeftWidth`, `borderBottomWidth`) to `.borderColor(role)` and `.border(undefined, width, edge)` for each edge; the sample app's `Borders.tsx` adds Mention's reply elbow and a notification row.
- A `borderWidth` beside an edge's own width (`borderWidth: 1, borderBottomWidth: 2`) stays a reason: React Native takes the edge's over the whole, the language would line the edge twice. A class's border colour beside a style's `borderColor` stays a reason (`border-color-overlap`): the inline colour wins in the JSX, the class's in the chain.
