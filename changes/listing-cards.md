---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: 'import Listing'
---

- BloomUI's `Listing` module (`import Listing`), the kit's listing card family ported from its code and drawn on the web and Android
  from one `.bloom` source: `ListingCard` (a home in a results grid: its photos paged with dots and, on the web under the pointer,
  previous and next buttons; title, rating, subtitle, location, dates, facts, price lines and total; the badge and status pill; the
  heart as a sibling of the card's link; a link by `href`, `onPress`, a long press or right click; `hoverZoom`; vertical, horizontal
  and compact; its skeleton), `ListingCardGrid` (columns by its own width through Bloom's `Grid`) and `ListingCardGridSkeleton`,
  `Shelf` (a titled row that scrolls sideways, with Show all) and `ShelfSkeleton`, `ListingFavoriteButton`, and the plain functions
  they compute with (`listingCardName`, `listingPriceLines`, `listingGridColumns`…), with their tests.
