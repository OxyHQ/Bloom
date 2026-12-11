---
package: '@oxy.so/bloom-language'
bump: patch
section: Changed
---

- Code nothing called is gone from the DOM runtime: the avatar engine's old procedural motion, pose blending and mood setter, its
  character resolvers and SVG id guards, the eye-ink frame painter and the face's reference projection, `createRectangle` and three
  unused corner roundings of the shape morph, `settleMarks`, and imports nothing read.
- One `own` (a node's own modifiers, `nodes.ts`) and one `element` (the element a modifier chain's node is, `core.ts`): six modules
  had their own copy of the first and five of the second.
