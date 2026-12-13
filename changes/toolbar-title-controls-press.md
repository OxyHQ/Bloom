---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Web: a control in a top toolbar's title (a view with `.onPress`, a tab, a Button, a link or a field in the title's place) takes its
  own press. The toolbar's strip lets the pointer through to the content (`pointer-events: none`) and only its sides, its search,
  its accessory and a `.titleAction` took it back, so a tap on a title's control reached the content under it: Mention's Clips
  "For You" and "Following" tabs played or paused the reel instead of switching the feed. The title's text and its box still let
  the pointer through, and a title hidden over media (`.titleReveal(.onScroll)`) is pressed by nobody.
