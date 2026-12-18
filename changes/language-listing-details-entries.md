---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Breaking
existing: unchanged
---

- The language's `ListingHeader`, `ListingHeaderAction`, `ListingPhotoGrid`, `HostCard`, `AmenityList`, `MortgageCalculator`,
  `ListingActionBar`, `RentalActionCard`, `SaleActionCard`, `PriceEstimate`, `PricePerAreaComparison` and `RatingSummary` nodes, the `listingHeaderSize`,
  `listingPhotoLayout` and `mortgageLayout` token sets and the `.price`, `.downPayment`, `.years` and `.annualRate` modifiers only they
  took, which no runtime drew, are gone from the spec: the names are BloomUI's `ListingDetails`, `ListingActions`, `PropertyInsights` and
  `RatingSummary` modules' views.
