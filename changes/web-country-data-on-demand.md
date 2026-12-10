---
package: '@oxy.so/bloom-language'
bump: patch
section: Performance
---

- `PhoneInput`'s and `CountryFlag`'s country tables (146 KB) load with the first field or flag that draws them, never with the page: a flag holds its box until its table is there, and the field's list follows the table when it arrives (`loadCountryData()` loads them ahead).
