---
package: '@oxy.so/bloom-language'
bump: minor
section: Compatibility
existing: unchanged
---

- The spec's `PriceRangeFilter`, `AreaRangeFilter`, `FilterTriggerButton`, `SwitchFilterRow`, `ToggleChipGroup`, `AmenityFilter`,
  `CountFilter`, `FeatureFilter`, `FloorFilter`, `FilterSection`, `FilterFooter`, `AvailabilityFilter` and
  `OfferingBadge` nodes are gone, with the `priceScale`, `featureFilterStyle`, `filterTriggerSize`, `offeringBadgeSize` and
  `offeringBadgeStyle` tokens and the `.date()` modifier only they took: no renderer drew them (the DOM stopped at B0960, Compose and
  SwiftUI had none). They are BloomUI's now, `import StayFilters`, drawn on every platform.
