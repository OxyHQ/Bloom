---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: 'import PhoneNumber'
---

- BloomUI's `PhoneNumber` (`ui/Sources/PhoneNumber`, docs/phone-number.mdx): a phone number kept as one string, `+<calling code>
  <number>`, split into the country and the number `PhoneInput` holds apart (`PhoneNumber.parse(_:fallbackCountry:)`) and joined
  back (`PhoneNumber.join(country:number:)`, `stored`), with `callingCode(of:)` and `PhoneNumberField(stored:title:fallbackCountry:placeholder:)`,
  `PhoneInput` over the string. Its calling codes are generated from the table `PhoneInput` draws (`country-data.ts`).
  `PhoneCountry` reads the same table: `PhoneCountry.all` (every `PhoneCountry`, its ISO code, English name and calling code), `PhoneCountry.find(_:)`
  and `PhoneCountry.find(name:)` (case aside), and `PhoneCountry.matching(digits:)` (the countries a string of digits starts with the calling
  code of, the longest first).
