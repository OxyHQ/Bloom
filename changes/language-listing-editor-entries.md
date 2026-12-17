---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Breaking
existing: changed
opt-in: 'import ListingEditor, import SortableMedia'
---

- The language's `SortablePhotoGrid` and `ListingQualityMeter` nodes, and the `onRetry`, `onAdd`, `addHint` and
  `imageVariant` modifiers only the grid took, which no runtime drew, are gone from the spec: the names are BloomUI's `SortableMedia`
  and `ListingEditor` modules' views (`import SortableMedia`, `import ListingEditor`).
