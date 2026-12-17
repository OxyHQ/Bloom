---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: 'import Tenancy'
---

- BloomUI's `Tenancy` (`import Tenancy`): the kit's tenancy cards, ported from its code, on the web and Android from one source.
  `LeaseSummaryCard` is a rental at a glance (the address, the parties, the period and its elapsed share, the rent, the deposit and
  the next payment with its status, the screen's actions); `RentPaymentList` the rent payments with the year's totals, as columns
  from the `sm` window and stacked rows below it, each with its status and an optional receipt button; `DocumentList` the
  tenancy's papers with their status and their Sign, view and download buttons; `TenancyTimeline` a history of events, complete,
  current or upcoming, in two densities; `MaintenanceRequestCard` a repair from the report to the fix (its category, priority,
  photos, the four stages as a timeline, the comment count and the screen's actions). Their words are `tenancy.` keys with their
  English as the default, every one replaceable by the app's ([the tenancy cards](docs/tenancy.mdx)).
- `Icon(.filePdf)`, `Icon(.fridge)` and `Icon(.tempHot)`, from Material (a PDF file, a kitchen appliance, a thermostat).
