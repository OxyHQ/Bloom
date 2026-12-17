---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Compatibility
existing: unchanged
---

- The language's `TenancyTimeline`, `LeaseSummaryCard`, `RentPaymentList`, `MaintenanceRequestCard` and `DocumentList` nodes and the
  `tenancyLayout` and `rentOutstandingTone` token sets, which no runtime drew (B0960 on the web, nothing on Android or iOS), are
  gone from the spec, with the `@oxy.so/bloom-language/tenancy` entry: the names are BloomUI's `Tenancy` module's views
  (`import Tenancy`).
