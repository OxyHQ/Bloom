---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Compatibility
existing: unchanged
---

- The language's `ListingCard`, `ListingCardGrid`, `Shelf`, `ShelfSkeleton` and `Carousel` nodes, with the `listingCardLayout`,
  `shelfLayout`, `arrowsPlacement`, `arrowsVisibility` and `carouselAlign` token sets and the `.arrows`, `.arrowsVisibility`,
  `.arrowsInset`, `.hidesUnavailableArrows`, `.dots`, `.round` and `.eyebrow` modifiers only they took, are gone from the spec: no
  runtime drew them (B0960 on the web, nothing on Android or iOS). The names are BloomUI's `Listing` module's views (`import Listing`)
  and its `Carousel` module's.
