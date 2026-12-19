---
package: '@oxy.so/bloom-language'
bump: minor
section: Compatibility
existing: unchanged
---

- The spec's `HomeSearchBar`, `SearchModeTabs`, `PropertyTypePicker`, `PropertyTypeSelector`, `SavedSearchCard`,
  `StaySearchCompact`, `StaySearchPanel`, `StaySearchStep` and `DestinationSuggestions` nodes are gone, with the
  `searchModeTabsStyle` tokens and the `.highlightedIndex()` modifier only they took: no renderer drew them (the DOM stopped at
  B0960, Compose and SwiftUI had none). They are BloomUI's now, `import HomeSearch`, drawn on every platform.
