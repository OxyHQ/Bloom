---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `BigInt`: exact integers of any size over the web's `bigint` and Android's `java.math.BigInteger`, for money in base units.
  `+ - * / %`, `<`, `power`, `divided(by:rounding:)` (`BigIntRounding`: `down`, `up`, `floor`, `ceiling`, `halfUp`,
  `halfEven`), `BigInt.parse(_:)`, `BigInt.parse(decimal:scale:rounding:)` (decimal text to base units),
  `multiplied(byDecimal:rounding:)` (a rate given as text), `rescaled(from:to:rounding:)`, `decimalText(scale:)` and
  `formatted(scale:locale:minimumFractionDigits:maximumFractionDigits:grouping:)`, exact for any size. `Codable` as a JSON
  string of digits (a JSON integer is read too).
