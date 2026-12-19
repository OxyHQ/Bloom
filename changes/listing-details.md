---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: 'import ListingDetails, import ListingActions, import PropertyInsights, import RatingSummary'
---

- A listing's page in BloomUI, on the web and Android from one source, ported from the kit's code
  ([a listing's page](docs/listing-details.mdx)): `ListingDetails` (`ListingHeader`, `ListingHeaderAction`, `ListingPhotoGrid`, `HostCard`,
  `AmenityList`), `ListingActions` (`RentalActionCard`, `SaleActionCard`, `MortgageCalculator`, `ListingActionBar`, `computeMortgage` and the
  cards' shell and parts), `PropertyInsights` (`PriceEstimate`, `PricePerAreaComparison`, the verdict and the bar's geometry) and `RatingSummary`.
  Every word has an English default under its key and takes the app's own. No shadows: the action cards are Bloom's card with its rim.
- Glyphs from Remix for a listing's page: `.calculator` (the sale card's mortgage line), `.car`, `.restaurant`, `.capsule`,
  `.stethoscope`, `.shoppingBasket`, `.seedling`, `.mac`, `.rectangle`, `.loopRight` and `.deleteBin6` (amenities and the services nearby).
