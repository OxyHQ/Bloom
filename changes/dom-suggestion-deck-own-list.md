---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- The welcome deck (`SuggestionStack`) on the DOM folds and fans its cards again: `SuggestionList` had taken the deck's own
  `bl-suggestion-list` class, so a page with the deck kept SuggestionList's rules, whose `display: flex`, `overflow-y: auto`, padding and
  card fill won over the deck's grid, and Alia's welcome drew its cards one under the other, clipped, with an empty gap under the first.
  SuggestionList's panel is now `bl-suggestions` (`bl-suggestions-empty`), and a test fails when a class the deck builds pulls in another
  node's part of the stylesheet.
- `.underlay(view)` sticks to the foot of whatever scrolls the page (the window, a sheet's body, a bounded pane) instead of its top: Alia's
  ambient field stays on the bottom edge of what is in sight, under the composer, while the cards scroll over it, and a sheet shorter than
  the window clips its top instead of hiding its foot (its top margin takes back its height; the page keeps the window's height through
  `.bl-underlaid::before`).
