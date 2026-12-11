// Bloom (math): the constants and members Math.bloom adds over `Double` and `Int`, and numbers
// written for a locale as `Intl.NumberFormat` writes them.
//
// `sqrt`, `pow`, `exp`, `log`, `log2`, `log10`, `sin`, `cos`, `tan`, `atan2` and `hypot` are
// Foundation's own free functions (the same IEEE results), and `Double.pi`, `isFinite` and
// `isNaN` are Swift's: nothing is declared for them here.
import Foundation

extension Double {
  /// Euler's number.
  public static let e: Double = M_E

  /// The square root (Bloom's property; Swift's method `squareRoot()` is the same value).
  public var squareRoot: Double { Foundation.sqrt(self) }

  /// The value as a person in `locale` writes it (`""`: the device's locale), as Math.bloom says:
  ///
  /// - `formatted(digits: 1)`: exactly that many decimal places (`1234.5` is `1,234.5` in English);
  /// - `formatted(fractionDigits: 0...3)`: at least 0 and at most 3 (JS's `toLocaleString()`);
  /// - `formatted(currency: "USD")`: in that currency (ISO 4217), with its own decimal places unless
  ///   `fractionDigits` (or `digits`) says otherwise (`$1,234.50`);
  /// - `formatted(percent: true)`: the value as a fraction shown in percent, Foundation's `.percent`
  ///   (`0.123` is `12.3%` with `fractionDigits: 0...1`); `currency` wins over it.
  ///
  /// With none of `digits` and `fractionDigits`, no decimal places. Halves round away from zero, as `Intl` rounds. (Pass at
  /// least one argument: `formatted()` alone is Foundation's.)
  public func formatted(
    digits: Int? = nil, fractionDigits: ClosedRange<Int>? = nil, currency: String? = nil, percent: Bool = false,
    locale: String = ""
  ) -> String {
    // A negative bound is the currency's own decimal places.
    var lo = -1
    var hi = -1
    if let range = fractionDigits {
      lo = range.lowerBound
      hi = range.upperBound
    } else if let exactly = digits {
      lo = exactly
      hi = exactly
    }
    if let code = currency { return formatCurrency(self, locale, code, lo, hi) }
    if lo < 0 { return formatNumber(self, locale, 0, 0, percent) }
    return formatNumber(self, locale, lo, hi, percent)
  }

  /// `formatted(fractionDigits: 4)`: exactly that many decimal places.
  public func formatted(fractionDigits: Int, currency: String? = nil, percent: Bool = false, locale: String = "") -> String {
    formatted(fractionDigits: fractionDigits...fractionDigits, currency: currency, percent: percent, locale: locale)
  }

  /// Compact (`1.2K`, `3.4M`, at most one decimal), as a person in `locale` writes it. `rounding: .towardZero` never rounds up to a
  /// figure the value has not reached (`9,999` is "9.9K"). The standard library's rule is Swift's own `FloatingPointRoundingRule`.
  public func compact(rounding: FloatingPointRoundingRule = .toNearestOrAwayFromZero, locale: String = "") -> String {
    formatCompact(rounding == .towardZero ? compactTowardZero(self) : self, locale)
  }

  /// A uniformly distributed value in `from..<to`.
  public static func random(in from: Double, to: Double) -> Double { from + Double.random(in: 0..<1) * (to - from) }
}

extension Int {
  /// The value as a person in `locale` writes it (`1234` is `1,234` in English); with `currency`, in that
  /// currency (`$1,234.00`); with `percent`, as that many percent, Foundation's integer `.percent` (`50` is
  /// `50%`). (Pass at least one argument: `formatted()` alone is Foundation's.)
  public func formatted(currency: String? = nil, percent: Bool = false, locale: String = "") -> String {
    if let code = currency { return formatCurrency(Double(self), locale, code, -1, -1) }
    return formatNumber(percent ? Double(self) / 100 : Double(self), locale, 0, 0, percent)
  }

  /// Compact (`1.2K`, `3.4M`, at most one decimal); `rounding: .towardZero` never rounds up (`9,999` is "9.9K").
  public func compact(rounding: FloatingPointRoundingRule = .toNearestOrAwayFromZero, locale: String = "") -> String {
    Double(self).compact(rounding: rounding, locale: locale)
  }

  /// Whether the value is even.
  public var isEven: Bool { self % 2 == 0 }

  /// A uniformly distributed integer in `from..<to` (`from` when the range is empty).
  public static func random(in from: Int, to: Int) -> Int { to > from ? Int.random(in: from..<to) : from }
}

/// `Intl.NumberFormat(locale, { style: percent ? "percent" : "decimal", minimumFractionDigits, maximumFractionDigits })`.
func formatNumber(_ n: Double, _ locale: String, _ minFraction: Int, _ maxFraction: Int, _ percent: Bool = false) -> String {
  if n.isNaN { return "NaN" }
  let digits = NumberFormatStyleConfiguration.Precision.fractionLength(minFraction...Swift.max(minFraction, maxFraction))
  let at = foundationLocale(locale)
  if percent {
    return n.formatted(FloatingPointFormatStyle<Double>.Percent(locale: at).precision(digits).rounded(rule: .toNearestOrAwayFromZero))
  }
  return n.formatted(FloatingPointFormatStyle<Double>.number.precision(digits).rounded(rule: .toNearestOrAwayFromZero).locale(at))
}

/// `Intl.NumberFormat(locale, { style: "currency", currency: code, minimumFractionDigits, maximumFractionDigits })`: a
/// negative bound leaves the currency's own decimal places.
func formatCurrency(_ n: Double, _ locale: String, _ code: String, _ minFraction: Int, _ maxFraction: Int) -> String {
  if n.isNaN { return "NaN" }
  var style = FloatingPointFormatStyle<Double>.Currency(code: code.uppercased(), locale: foundationLocale(locale))
    .rounded(rule: .toNearestOrAwayFromZero)
  if minFraction >= 0 { style = style.precision(.fractionLength(minFraction...Swift.max(minFraction, maxFraction))) }
  return n.formatted(style)
}

/// `n` cut toward zero to what `compact` shows of it: a tenth of its unit, a whole number under a thousand (`Math.bloom`).
func compactTowardZero(_ n: Double) -> Double {
  if !n.isFinite { return n }
  let size = Swift.abs(n)
  var unit = 1.0
  for step in [1000.0, 1_000_000.0, 1_000_000_000.0, 1_000_000_000_000.0] where size >= step { unit = step }
  let shown = unit == 1.0 ? size.rounded(.down) : (size * 10.0 / unit).rounded(.down) * unit / 10.0
  return n < 0 ? -shown : shown
}

/// `Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }).format(n)`.
func formatCompact(_ n: Double, _ locale: String) -> String {
  if n.isNaN { return "NaN" }
  let style = FloatingPointFormatStyle<Double>.number
    .notation(.compactName)
    .precision(.fractionLength(0...1))
    .rounded(rule: .toNearestOrAwayFromZero)
    .locale(foundationLocale(locale))
  return n.formatted(style)
}
