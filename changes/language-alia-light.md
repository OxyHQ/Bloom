---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `.aliaLight(corner?, paused?)`: Alia's light round a view, a universal paint modifier (its `corner` token is the
  outline's radius, `full` a pill; `paused` rests the light). The DOM runtime draws it (`m$aliaLight`,
  `src/dom/alia-light.ts`); the React host draws the view as it is.
