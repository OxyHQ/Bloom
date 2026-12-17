---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: 'import StayFilters'
---

- BloomUI's `StayFilters` (`import StayFilters`), a home app's filters ported from the kit's in `.bloom` on Bloom's bases and BloomUI's
  `RangeSlider`, so the web, Android and iOS draw one source: `FilterSection`, `FilterFooter`, `FilterTriggerButton` (the count badge,
  "Filters, 3 applied") and `SwitchFilterRow`; `PriceRangeFilter` (the histogram whose bars meet the slider's rail, the slider, the
  Minimum and Maximum fields that commit a draft on leaving, a log scale over 200 positions for sale prices) and `AreaRangeFilter`
  (either end open, a slider on request); the pills on Bloom's `Chip` at its regular rung in its inverted look: `ToggleChipGroup`,
  `AmenityFilter` (the first six, "Show more"), `CountFilter` ("Any", 1 to "8+" in a sideways row), `FeatureFilter` (eleven features,
  pills or two columns of checkboxes) and `FloorFilter`; `AvailabilityFilter` (now, or from a day with Bloom's date picker); and
  `OfferingBadge` (For rent, For sale, Vacation rental, Swap on Bloom's Badge in fixed tones).
