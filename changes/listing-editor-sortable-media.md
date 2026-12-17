---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: 'import ListingEditor, import SortableMedia'
---

- BloomUI `ListingEditor` (`ui/Sources/ListingEditor`): `ListingQualityMeter` (a score ring, the checklist that takes the person to each open step, tips), with `listingQualityScore` and
  `listingQualitySummary`. BloomUI `SortableMedia` (`ui/Sources/SortableMedia`): `SortablePhotoGrid`, the photos in order with the
  cover's pill, a tile per upload in flight or failed (Retry), the add tile, move buttons everywhere and dragging with a mouse or a pen
  on the web. Ported from the kit's code; drawn from Bloom's nodes on the web, Android and iOS.
