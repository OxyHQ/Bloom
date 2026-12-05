---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `SuggestionStack` on the DOM draws its folded stack with each card's own rim (the next two cards show as rounded edges behind the
  first), keeps a card's text through the opening (its cover and detail cross-fade over one stretch, their opacities adding up to one) and
  has a magnetic opening: the page rests at the top or at the stop and never between (CSS scroll snap for touch and the keyboard, which the
  browser resolves in the one animation of its own scrolling; one smooth scroll per turn of the wheel, whose direction picks the end), while
  past the stop the cards scroll freely.
