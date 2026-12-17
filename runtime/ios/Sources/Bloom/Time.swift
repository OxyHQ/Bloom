// Bloom (time): `Date` is Foundation's `Date`, `Duration` is Swift's `Duration`, the
// monotonic clock is `ContinuousClock.Instant` and `Calendar` is Foundation's `Calendar`;
// these are Bloom's members on them, with the JS runtime's semantics (proleptic Gregorian
// fields, `Date.parse`'s ISO 8601, `toISOString`).
import Foundation

// MARK: - Date

extension Date {
  /// The instant `ms` milliseconds after 1970 (what JS APIs and many servers send).
  public init(millisecondsSince1970 ms: Double) { self.init(timeIntervalSince1970: ms / 1000.0) }

  /// The instant `text` names, read by `strategy` (`try? Date(text, strategy: .iso8601)`), as
  /// `Date.parse(iso8601:)` reads it; throws a `DateParseError` when it names none. (Foundation's
  /// `Date(_:strategy:)` takes its own, stricter, strategies.)
  public init(_ text: String, strategy: DateParseStrategy) throws {
    guard let date = Date.parse(iso8601: text) else { throw DateParseError(text: text) }
    self = date
  }

  /// The instant `ms` milliseconds after 1970 (what JS APIs and many servers send).
  public static func fromMilliseconds(_ ms: Double) -> Date { Date(timeIntervalSince1970: ms / 1000.0) }

  /// The instant an ISO 8601 string names (`2026-11-26T18:30:00Z`, `2026-11-26`), or `none`.
  /// JS's `Date.parse` for the ISO forms: a date alone is UTC, a date and time without an
  /// offset is the device's local time. (The non-ISO forms V8 also guesses at,
  /// `"Nov 26 2026"`, are `none`.)
  public static func parse(iso8601 text: String) -> Date? {
    parseISOMilliseconds(text, timeZone: .current).map { Date.fromMilliseconds($0) }
  }

  /// Milliseconds since 1970.
  public var millisecondsSince1970: Double { timeIntervalSince1970 * 1000.0 }

  /// The instant as ISO 8601 in UTC, with milliseconds (`2026-11-26T18:30:00.000Z`: JS's
  /// `toISOString`).
  public var iso8601: String { isoString(millisecondsSince1970) }

  /// The instant `duration` later (earlier when negative).
  public func adding(_ duration: Duration) -> Date { Date(timeIntervalSince1970: timeIntervalSince1970 + duration.seconds) }

  /// How long from this instant to `other` (negative when `other` is earlier): Bloom's
  /// `distance(to:)`, which Foundation's `distance(to:) -> TimeInterval` would shadow.
  public func duration(to other: Date) -> Duration { Duration(seconds: other.timeIntervalSince1970 - timeIntervalSince1970) }

  /// Whether this instant is before `other`.
  public func isBefore(_ other: Date) -> Bool { self < other }

  /// Whether this instant is after `other`.
  public func isAfter(_ other: Date) -> Bool { self > other }

  /// The date written for a person in `locale` (`""`: the preferred one) and `timeZone` (`""`:
  /// the device's; an IANA name, `"UTC"`, `"Asia/Tokyo"`): in `format`, or, with `date:` or
  /// `time:`, in those styles (Swift's `formatted(date: .abbreviated, time: .shortened)`).
  /// `.relative`, `.relativeTime` and `.abbreviated` are relative to `now`. The same text as the
  /// JS runtime's `Intl` and Android's ICU. (Always pass an argument: `formatted()` alone is
  /// Foundation's own, and so is `formatted(date:time:)` with those two alone, which Swift prefers
  /// over this one: write `locale:` too, `""` for the preferred one.)
  public func formatted(
    _ format: DateFormat = .dateTime,
    date: DateStyle? = nil,
    time: TimeStyle? = nil,
    locale: String = "",
    timeZone: String = "",
    now: Date = Date()
  ) -> String {
    if date != nil || time != nil {
      return formatDate(millisecondsSince1970, locale, (date ?? .omitted).intlName, (time ?? .omitted).intlName, timeZone)
    }
    switch format.kind {
    case .relative:
      return relativeText(timeIntervalSince1970 - now.timeIntervalSince1970, locale, "long")
    case .relativeUnits(let presentation, let style):
      if let allowed = format.fields["allowed"] {
        return relativeFieldsText(timeIntervalSince1970 - now.timeIntervalSince1970, locale, style.intlName, presentation == .numeric, allowed)
      }
      return relativeUnitsText(timeIntervalSince1970 - now.timeIntervalSince1970, locale, style.intlName, presentation == .numeric)
    case .abbreviated:
      return abbreviatedText(now.timeIntervalSince1970 - timeIntervalSince1970)
    case .iso8601:
      return iso8601
    case .fields:
      let fields =
        format.fields.isEmpty
        ? ["year": "numeric", "month": "numeric", "day": "numeric", "hour": "numeric", "minute": "2-digit"]
        : format.fields
      return formatDateFields(millisecondsSince1970, locale, fields, timeZone)
    }
  }

  /// The calendar fields in the device's time zone (in UTC with `utc`).
  public func components(utc: Bool = false) -> BloomDateComponents {
    dateParts(millisecondsSince1970, utc ? TimeZone(identifier: "UTC")! : .current)
  }
}

/// How `Date(_:strategy:)` reads a date's text.
public enum DateParseStrategy: Sendable, Hashable {
  /// ISO 8601 (`2026-11-26T18:30:00Z`), as JS's `Date.parse` reads it.
  case iso8601
}

/// Text `Date(_:strategy:)` could not read as a date.
public struct DateParseError: Error, Equatable, Hashable, Sendable {
  public let text: String

  public init(text: String) { self.text = text }
}

/// How much of a date `formatted(date:time:)` shows (Swift's `Date.FormatStyle.DateStyle`).
public enum DateStyle: Sendable, Hashable, CaseIterable {
  /// No date.
  case omitted
  /// "11/26/2026": the numeric date with the full year, as Swift writes it (Intl's numeric
  /// `year`, `month` and `day`, not its `short` style's "11/26/26").
  case numeric
  /// "Nov 26, 2026" (Intl's `medium`).
  case abbreviated
  /// "November 26, 2026" (Intl's `long`).
  case long
  /// "Thursday, November 26, 2026" (Intl's `full`).
  case complete

  /// The style as `formatDate` takes it.
  var intlName: String {
    switch self {
    case .omitted: "omitted"
    case .numeric: "numeric"
    case .abbreviated: "medium"
    case .long: "long"
    case .complete: "full"
    }
  }
}

/// How much of a time `formatted(date:time:)` shows (Swift's `Date.FormatStyle.TimeStyle`).
public enum TimeStyle: Sendable, Hashable, CaseIterable {
  /// No time.
  case omitted
  /// "6:30 PM" (Intl's `short`).
  case shortened
  /// "6:30:00 PM" (Intl's `medium`).
  case standard
  /// "6:30:00 PM UTC" (Intl's `long`).
  case complete

  /// The style as `formatDate` takes it.
  var intlName: String {
    switch self {
    case .omitted: "omitted"
    case .shortened: "short"
    case .standard: "medium"
    case .complete: "long"
    }
  }
}

/// A field's digits: "6" or "06" (Intl's `numeric` and `2-digit`).
public enum DigitStyle: Sendable, Hashable, CaseIterable {
  case defaultDigits
  case twoDigits

  var intlName: String { self == .twoDigits ? "2-digit" : "numeric" }
}

/// Whether and how an hour shows its AM/PM (Swift's `Date.FormatStyle.Symbol.Hour.AMPMStyle`),
/// in a locale whose clock has one: a 24-hour locale's hour has none.
public enum AMPMStyle: Sendable, Hashable, CaseIterable {
  /// No AM/PM: "6", in the locale's clock.
  case omitted
  /// The AM/PM: "6 PM" (Intl writes one width of it, the locale's).
  case narrow
  /// The AM/PM: "6 PM".
  case abbreviated
  /// The AM/PM: "6 PM" (Intl writes one width of it, the locale's).
  case wide
}

/// How an hour is written (Swift's `Date.FormatStyle.Symbol.Hour`): its digits, and its AM/PM.
/// The hour is in the locale's clock, as Swift's is ("6 PM" in English, "18" in Spanish); a
/// style's `.locale(_:)` with a `Locale.HourCycle` chooses another.
public struct HourStyle: Sendable, Hashable {
  let digits: String
  let amPM: AMPMStyle

  /// "6 PM", or "18" in a 24-hour locale ("6" with `.omitted`).
  public static func defaultDigits(amPM: AMPMStyle) -> HourStyle { HourStyle(digits: "numeric", amPM: amPM) }
  /// "06 PM", or "18" in a 24-hour locale ("06" with `.omitted`).
  public static func twoDigits(amPM: AMPMStyle) -> HourStyle { HourStyle(digits: "2-digit", amPM: amPM) }
  /// "6", or "18" in a 24-hour locale: no AM/PM.
  public static var defaultDigitsNoAMPM: HourStyle { HourStyle(digits: "numeric", amPM: .omitted) }
  /// "06", or "18" in a 24-hour locale: no AM/PM.
  public static var twoDigitsNoAMPM: HourStyle { HourStyle(digits: "2-digit", amPM: .omitted) }
}

/// How long a time zone's name is (Swift's `Date.FormatStyle.Symbol.TimeZone.Width`).
public enum TimeZoneWidth: Sendable, Hashable, CaseIterable {
  /// "CEST", "CET", "GMT+2".
  case short
  /// "Central European Summer Time", "Central European Time", "GMT+02:00".
  case long
}

/// How a time zone is named (Swift's `Date.FormatStyle.Symbol.TimeZone`): its name at the date, its name for the whole year, or its
/// offset from GMT, as Intl's `timeZoneName` writes it for the locale.
public struct TimeZoneStyle: Sendable, Hashable {
  let intl: String

  /// The zone's name at the date, summer time included: "CEST" (Intl's `short`, `long`).
  public static func specificName(_ width: TimeZoneWidth) -> TimeZoneStyle { TimeZoneStyle(intl: width == .short ? "short" : "long") }
  /// The zone's name whatever the season: "CET" (Intl's `shortGeneric`, `longGeneric`).
  public static func genericName(_ width: TimeZoneWidth) -> TimeZoneStyle {
    TimeZoneStyle(intl: width == .short ? "shortGeneric" : "longGeneric")
  }
  /// The zone's offset from GMT: "GMT+2" (Intl's `shortOffset`, `longOffset`).
  public static func localizedGMT(_ width: TimeZoneWidth) -> TimeZoneStyle {
    TimeZoneStyle(intl: width == .short ? "shortOffset" : "longOffset")
  }
}

/// How a month is written (Swift's `Date.FormatStyle.Symbol.Month`).
public enum MonthStyle: Sendable, Hashable, CaseIterable {
  /// "11" (Intl's `numeric`).
  case defaultDigits
  /// "11" padded: "01" (Intl's `2-digit`).
  case twoDigits
  /// "November" (Intl's `long`).
  case wide
  /// "Nov" (Intl's `short`).
  case abbreviated
  /// "N" (Intl's `narrow`).
  case narrow

  var intlName: String {
    switch self {
    case .defaultDigits: "numeric"
    case .twoDigits: "2-digit"
    case .wide: "long"
    case .abbreviated: "short"
    case .narrow: "narrow"
    }
  }
}

/// How a weekday is written (Swift's `Date.FormatStyle.Symbol.Weekday`).
public enum WeekdayStyle: Sendable, Hashable, CaseIterable {
  /// "Thursday" (Intl's `long`).
  case wide
  /// "Thu" (Intl's `short`).
  case abbreviated
  /// "T" (Intl's `narrow`).
  case narrow

  var intlName: String {
    switch self {
    case .wide: "long"
    case .abbreviated: "short"
    case .narrow: "narrow"
    }
  }
}

/// How a relative date names its distance (Swift's `Date.RelativeFormatStyle.Presentation`).
public enum RelativePresentation: Sendable, Hashable, CaseIterable {
  /// Always a number: "1 day ago", "in 1 day" (Intl's `numeric: "always"`).
  case numeric
  /// A word where the language has one: "yesterday", "tomorrow", "now" (Intl's `numeric: "auto"`).
  case named
}

/// How long a relative date's unit is written (Swift's `Date.RelativeFormatStyle.UnitsStyle`).
public enum RelativeUnitsStyle: Sendable, Hashable, CaseIterable {
  /// "3 minutes ago" (Intl's `long`).
  case wide
  /// "3 min. ago" (Intl's `short`).
  case abbreviated
  /// "3m ago" (Intl's `narrow`).
  case narrow

  var intlName: String {
    switch self {
    case .wide: "long"
    case .abbreviated: "short"
    case .narrow: "narrow"
    }
  }
}

/// A unit a relative date may be written in (Swift's `Date.RelativeFormatStyle.Field`): `.relativeTime(…, allowedFields:)` writes the
/// distance in the largest of the ones it is given that it reaches (Time.bloom's `RelativeField`).
public enum RelativeField: String, Sendable, Hashable, CaseIterable {
  case year, month, week, day, hour, minute, second
}

/// How `Date.formatted(_:)` writes a date (Swift's `FormatStyle`): `.relative`, `.relativeTime`,
/// `.abbreviated`, `.iso8601`, or `.dateTime` and the fields it shows, each in its style, as Intl
/// writes them for the locale (`.dateTime.month(.abbreviated).day()` is "Nov 26" in English,
/// "26 nov" in Spanish).
public struct DateFormat: Sendable, Hashable {
  enum Kind: Sendable, Hashable {
    case relative
    case relativeUnits(RelativePresentation, RelativeUnitsStyle)
    case abbreviated
    case iso8601
    case fields
  }

  let kind: Kind
  /// Intl's options for `.fields` (and the standard library's `locale`, `hourCycle`, `amPM`).
  let fields: [String: String]

  /// "2 minutes ago", "in 3 days", "yesterday".
  public static var relative: DateFormat { DateFormat(kind: .relative, fields: [:]) }
  /// "8 days ago", "3 min. ago" (Swift's `.relative(presentation:unitsStyle:)`, named apart from
  /// `.relative`): the largest unit the distance reaches (seconds under 45, minutes under 45,
  /// hours under 22, days under 26, months under 320, then years: no weeks). `.numeric` always
  /// writes the number ("1 day ago"), `.named` a word where the language has one ("yesterday").
  ///
  /// `allowedFields` are the units the app allows: the distance is written in the largest of them it reaches, in the whole units that have
  /// passed, never rounded up (fifty minutes ago is "50 minutes ago" with `[.minute, .hour, .day]`, never "1 hour ago"); within the
  /// smallest one it is none of that unit ("this minute"). Time.bloom's, the same text on every platform.
  public static func relativeTime(
    presentation: RelativePresentation,
    unitsStyle: RelativeUnitsStyle = .wide,
    allowedFields: [RelativeField] = []
  ) -> DateFormat {
    let allowed = allowedFields.isEmpty ? [:] : ["allowed": "," + allowedFields.map(\.rawValue).joined(separator: ",") + ","]
    return DateFormat(kind: .relativeUnits(presentation, unitsStyle), fields: allowed)
  }
  /// "2m", "3h", "4d": the short form timelines use.
  public static var abbreviated: DateFormat { DateFormat(kind: .abbreviated, fields: [:]) }
  /// `2026-11-26T18:30:00.000Z`.
  public static var iso8601: DateFormat { DateFormat(kind: .iso8601, fields: [:]) }
  /// The fields named after it (`.dateTime.year().month().day()`); with none, the numeric date and
  /// the time ("11/26/2026, 6:30 PM").
  public static var dateTime: DateFormat { DateFormat(kind: .fields, fields: [:]) }

  /// The year: "2026" ("26" with `.twoDigits`).
  public func year(_ style: DigitStyle = .defaultDigits) -> DateFormat { field("year", style.intlName) }
  /// The month, "Nov" by default.
  public func month(_ style: MonthStyle = .abbreviated) -> DateFormat { field("month", style.intlName) }
  /// The day of the month: "26".
  public func day(_ style: DigitStyle = .defaultDigits) -> DateFormat { field("day", style.intlName) }
  /// The weekday, "Thu" by default.
  public func weekday(_ style: WeekdayStyle = .abbreviated) -> DateFormat { field("weekday", style.intlName) }
  /// The hour, in the locale's clock ("6 PM", "18"); `.defaultDigits(amPM:)` and
  /// `.twoDigits(amPM:)` choose its digits and whether it shows its AM/PM.
  public func hour(_ style: HourStyle? = nil) -> DateFormat {
    guard let style else { return field("hour", "numeric") }
    let hour = field("hour", style.digits)
    return style.amPM == .omitted ? hour.field("amPM", "omitted") : hour
  }
  /// The minute: "30".
  public func minute(_ style: DigitStyle = .defaultDigits) -> DateFormat { field("minute", style.intlName) }
  /// The second: "05".
  public func second(_ style: DigitStyle = .defaultDigits) -> DateFormat { field("second", style.intlName) }
  /// The time zone's name, "CEST" by default (Swift's `.timeZone(.specificName(.short))`): the zone `formatted`'s `timeZone:`
  /// names, else the device's.
  public func timeZone(_ style: TimeZoneStyle = .specificName(.short)) -> DateFormat { field("timeZoneName", style.intl) }
  /// Written for `locale` (Swift's `Date.FormatStyle.locale(_:)`), over `formatted`'s `locale:`;
  /// its hour cycle, if it has one, is the clock:
  /// `.locale(BloomLocale(identifier: "en", hourCycle: .zeroToTwentyThree))` is "18:30".
  public func locale(_ locale: BloomLocale) -> DateFormat {
    let written = field("locale", locale.identifier)
    guard let cycle = locale.hourCycle else { return written }
    return written.field("hourCycle", cycle.intlName)
  }

  func field(_ name: String, _ value: String) -> DateFormat {
    var fields = self.fields
    fields[name] = value
    return DateFormat(kind: .fields, fields: fields)
  }
}

/// Bloom's `DateComponents`: the calendar fields of a date, all present (`month` 1–12,
/// `weekday` 1 = Sunday … 7). Foundation's `DateComponents` has optional fields.
public struct BloomDateComponents: Equatable, Hashable, Sendable {
  public let year: Int
  public let month: Int
  public let day: Int
  public let hour: Int
  public let minute: Int
  public let second: Int
  public let weekday: Int

  public init(year: Int, month: Int, day: Int, hour: Int, minute: Int, second: Int, weekday: Int) {
    self.year = year
    self.month = month
    self.day = day
    self.hour = hour
    self.minute = minute
    self.second = second
    self.weekday = weekday
  }
}

/// "in 3 minutes" / "2 hours ago": the largest unit that fits (Time.bloom's `relativeText`).
func relativeText(_ seconds: Double, _ locale: String, _ style: String) -> String {
  let size = Swift.abs(seconds)
  func f(_ v: Double, _ unit: String) -> String { formatRelative(Double(v.bloomRounded()), unit, locale, style) }
  if size < 60.0 { return f(seconds, "second") }
  if size < 3600.0 { return f(seconds / 60.0, "minute") }
  if size < 86400.0 { return f(seconds / 3600.0, "hour") }
  if size < 604800.0 { return f(seconds / 86400.0, "day") }
  if size < 2629800.0 { return f(seconds / 604800.0, "week") }
  if size < 31557600.0 { return f(seconds / 2629800.0, "month") }
  return f(seconds / 31557600.0, "year")
}

/// "8 days ago": `.relativeTime`'s steps (Time.bloom's, the kit's `formatRelativeTime`), no weeks;
/// within 45 seconds no time at all ("now"; "in 0 seconds" numerically).
func relativeUnitsText(_ seconds: Double, _ locale: String, _ style: String, _ numeric: Bool) -> String {
  let size = Swift.abs(seconds)
  func write(_ value: Double, _ unit: String) -> String {
    let n = Double(value.bloomRounded())
    return numeric ? formatRelativeNumeric(n, unit, locale, style) : formatRelative(n, unit, locale, style)
  }
  if size < 45.0 { return write(0.0, "second") }
  if size < 2700.0 { return write(seconds / 60.0, "minute") }
  if size < 79200.0 { return write(seconds / 3600.0, "hour") }
  if size < 2_246_400.0 { return write(seconds / 86400.0, "day") }
  if size < 27_648_000.0 { return write(seconds / 2_592_000.0, "month") }
  return write(seconds / 31_536_000.0, "year")
}

/// "50 minutes ago" (`allowedFields:`, written `,day,hour,minute,`): Time.bloom's `relativeFieldsText`, the largest allowed unit the
/// distance reaches in the whole units that have passed (cut toward zero), and within the smallest none of it.
func relativeFieldsText(_ seconds: Double, _ locale: String, _ style: String, _ numeric: Bool, _ allowed: String) -> String {
  func write(_ value: Double, _ unit: String) -> String {
    numeric ? formatRelativeNumeric(value, unit, locale, style) : formatRelative(value, unit, locale, style)
  }
  let lengths: [(String, Double)] = [
    ("year", 31_536_000.0), ("month", 2_592_000.0), ("week", 604_800.0), ("day", 86400.0), ("hour", 3600.0), ("minute", 60.0),
    ("second", 1.0),
  ]
  let size = Swift.abs(seconds)
  var smallest = "second"
  for (unit, length) in lengths where allowed.contains(",\(unit),") {
    smallest = unit
    let whole = (size / length).rounded(.down)
    if whole >= 1.0 { return write(seconds < 0.0 ? -whole : whole, unit) }
  }
  return write(0.0, smallest)
}

/// "now", "5m", "3h", "2d", "4w", "1y": how long ago, in a timeline's short form.
func abbreviatedText(_ ago: Double) -> String {
  let s = Swift.abs(ago)
  if s < 60.0 { return "now" }
  if s < 3600.0 { return "\((s / 60.0).floor())m" }
  if s < 86400.0 { return "\((s / 3600.0).floor())h" }
  if s < 604800.0 { return "\((s / 86400.0).floor())d" }
  if s < 31557600.0 { return "\((s / 604800.0).floor())w" }
  return "\((s / 31557600.0).floor())y"
}

// MARK: - Calendar arithmetic (JS's: proleptic Gregorian, integer milliseconds)

private let msPerDay = 86_400_000.0

private func floorDiv(_ a: Int, _ b: Int) -> Int { a >= 0 ? a / b : -((-a + b - 1) / b) }

/// Days since 1970-01-01 of a proleptic Gregorian date (month 1–12).
func daysFromCivil(_ year: Int, _ month: Int, _ day: Int) -> Int {
  let y = month <= 2 ? year - 1 : year
  let era = floorDiv(y, 400)
  let yoe = y - era * 400
  let mp = month > 2 ? month - 3 : month + 9
  let doy = (153 * mp + 2) / 5 + day - 1
  let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy
  return era * 146_097 + doe - 719_468
}

/// The proleptic Gregorian date of a day since 1970-01-01.
func civilFromDays(_ days: Int) -> (year: Int, month: Int, day: Int) {
  let z = days + 719_468
  let era = floorDiv(z, 146_097)
  let doe = z - era * 146_097
  let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365
  let doy = doe - (365 * yoe + yoe / 4 - yoe / 100)
  let mp = (5 * doy + 2) / 153
  let d = doy - (153 * mp + 2) / 5 + 1
  let m = mp < 10 ? mp + 3 : mp - 9
  return (yoe + era * 400 + (m <= 2 ? 1 : 0), m, d)
}

/// JS's `MakeDay` + `MakeTime`, in milliseconds of "local" time: months and days overflow
/// into the next ones (`month: 13` is January of the next year).
func makeMilliseconds(_ year: Int, _ month: Int, _ day: Int, _ hour: Int, _ minute: Int, _ second: Int, _ ms: Double = 0) -> Double {
  let m0 = month - 1
  let y = year + floorDiv(m0, 12)
  let m = m0 - floorDiv(m0, 12) * 12 + 1
  let days = daysFromCivil(y, m, 1) + day - 1
  return Double(days) * msPerDay + Double(hour) * 3_600_000 + Double(minute) * 60_000 + Double(second) * 1000 + ms
}

/// The UTC milliseconds of local milliseconds `local` in `zone` (JS's `UTC(t)`; in a gap the
/// earlier offset applies).
func utcMilliseconds(fromLocal local: Double, in zone: TimeZone) -> Double {
  let guess = Double(zone.secondsFromGMT(for: Date.fromMilliseconds(local))) * 1000
  let first = local - guess
  let actual = Double(zone.secondsFromGMT(for: Date.fromMilliseconds(first))) * 1000
  return actual == guess ? first : local - actual
}

/// JS's `toISOString` of `ms` (`Invalid Date` past ±8.64e15).
func isoString(_ ms: Double) -> String {
  guard ms.isFinite, Swift.abs(ms) <= 8.64e15 else { return "Invalid Date" }
  let t = Int(ms.rounded(.towardZero)) + 0
  let days = floorDiv(t, 86_400_000)
  let inDay = t - days * 86_400_000
  let (y, m, d) = civilFromDays(days)
  let year: String
  if y >= 0 && y <= 9999 {
    year = pad(y, 4)
  } else {
    year = (y < 0 ? "-" : "+") + pad(Swift.abs(y), 6)
  }
  let h = inDay / 3_600_000
  let mi = inDay / 60_000 % 60
  let s = inDay / 1000 % 60
  let milli = inDay % 1000
  return "\(year)-\(pad(m, 2))-\(pad(d, 2))T\(pad(h, 2)):\(pad(mi, 2)):\(pad(s, 2)).\(pad(milli, 3))Z"
}

private func pad(_ n: Int, _ width: Int) -> String {
  let s = String(n)
  return s.count >= width ? s : String(repeating: "0", count: width - s.count) + s
}

/// The calendar fields of `ms` in `zone`, as JS's `Date` getters read them.
func dateParts(_ ms: Double, _ zone: TimeZone) -> BloomDateComponents {
  let t = ms.rounded(.towardZero)
  let offset = Double(zone.secondsFromGMT(for: Date.fromMilliseconds(t))) * 1000
  let local = Int(t + offset)
  let days = floorDiv(local, 86_400_000)
  let inDay = local - days * 86_400_000
  let (y, m, d) = civilFromDays(days)
  let weekday = ((days % 7) + 7 + 4) % 7 + 1 // 1970-01-01 was a Thursday
  return BloomDateComponents(
    year: y, month: m, day: d, hour: inDay / 3_600_000, minute: inDay / 60_000 % 60, second: inDay / 1000 % 60, weekday: weekday)
}

/// JS's `Date.parse` of the ISO 8601 forms (and V8's leniencies: lower-case `t`/`z`, a space
/// for `T`, any number of fraction digits, an offset without its colon), in milliseconds.
func parseISOMilliseconds(_ text: String, timeZone: TimeZone) -> Double? {
  let c = Array(text.utf8)
  var i = 0
  func digits(_ n: Int) -> Int? {
    guard i + n <= c.count else { return nil }
    var v = 0
    for k in 0..<n {
      let ch = c[i + k]
      guard ch >= 48 && ch <= 57 else { return nil }
      v = v * 10 + Int(ch - 48)
    }
    i += n
    return v
  }
  func peek(_ ch: Character) -> Bool { i < c.count && c[i] == ch.asciiValue! }
  // Year: YYYY or ±YYYYYY.
  var year: Int
  if peek("+") || peek("-") {
    let negative = peek("-")
    i += 1
    guard let y = digits(6) else { return nil }
    if negative && y == 0 { return nil }
    year = negative ? -y : y
  } else {
    guard let y = digits(4) else { return nil }
    year = y
  }
  var month = 1
  var day = 1
  if peek("-") {
    i += 1
    guard let m = digits(2), (1...12).contains(m) else { return nil }
    month = m
    if peek("-") {
      i += 1
      guard let d = digits(2), (1...31).contains(d) else { return nil }
      day = d
    }
  }
  var hour = 0
  var minute = 0
  var second = 0
  var fraction = 0.0
  var hasTime = false
  var offsetMs: Double?
  if i < c.count && (peek("T") || peek("t") || peek(" ")) {
    i += 1
    hasTime = true
    guard let h = digits(2), peek(":") else { return nil }
    i += 1
    guard let mi = digits(2) else { return nil }
    hour = h
    minute = mi
    if peek(":") {
      i += 1
      guard let s = digits(2) else { return nil }
      second = s
      if peek(".") {
        i += 1
        var scale = 100.0
        var any = false
        while i < c.count && c[i] >= 48 && c[i] <= 57 {
          fraction += Double(c[i] - 48) * scale
          scale /= 10
          i += 1
          any = true
        }
        if !any { return nil }
        fraction = fraction.rounded(.down)
      }
    }
    guard hour < 24 || (hour == 24 && minute == 0 && second == 0 && fraction == 0), minute < 60, second < 60 else {
      return nil
    }
    if peek("Z") || peek("z") {
      i += 1
      offsetMs = 0
    } else if peek("+") || peek("-") {
      let sign: Double = peek("-") ? -1 : 1
      i += 1
      guard let oh = digits(2) else { return nil }
      if peek(":") { i += 1 }
      guard let om = digits(2), oh < 24, om < 60 else { return nil }
      offsetMs = sign * Double(oh * 3_600_000 + om * 60_000)
    }
  }
  guard i == c.count else { return nil }
  let local = makeMilliseconds(year, month, day, hour, minute, second, fraction)
  let ms: Double
  if let offsetMs {
    ms = local - offsetMs
  } else if hasTime {
    ms = utcMilliseconds(fromLocal: local, in: timeZone)
  } else {
    ms = local
  }
  return Swift.abs(ms) <= 8.64e15 ? ms : nil
}

// MARK: - Duration

extension Duration {
  /// A duration of `seconds` (Bloom's `Duration(seconds:)`).
  public init(seconds: Double) { self = .seconds(seconds) }

  /// The length in seconds.
  public var seconds: Double { Double(components.seconds) + Double(components.attoseconds) / 1e18 }

  /// The length in milliseconds.
  public var milliseconds: Double { Double(components.seconds) * 1000.0 + Double(components.attoseconds) / 1e15 }

  /// `n` minutes.
  public static func minutes(_ n: Double) -> Duration { .seconds(n * 60.0) }

  /// `n` hours.
  public static func hours(_ n: Double) -> Duration { .seconds(n * 3600.0) }

  /// `n` days of 24 hours.
  public static func days(_ n: Double) -> Duration { .seconds(n * 86400.0) }

  /// The two durations added.
  public func plus(_ other: Duration) -> Duration { self + other }

  /// The duration `factor` times over.
  public func times(_ factor: Double) -> Duration { self * factor }

  /// Its two largest units: "1h 5m", "5m 3s", "42s" (whole seconds, cut; a negative length is 0s).
  public var unitsText: String {
    let total = Swift.max(0, seconds.floor())
    let h = total / 3600
    let m = (total % 3600) / 60
    let sec = total % 60
    if h > 0 { return "\(h)h \(m)m" }
    if m > 0 { return "\(m)m \(sec)s" }
    return "\(sec)s"
  }

  /// "1:05", "1:02:03": as a player shows it.
  public var clockText: String {
    let total = seconds.floor()
    let h = total / 3600
    let m = (total % 3600) / 60
    let sec = total % 60
    let mm = h > 0 ? "\(m)".paddingStart(to: 2, with: "0") : "\(m)"
    let ss = "\(sec)".paddingStart(to: 2, with: "0")
    return h > 0 ? "\(h):\(mm):\(ss)" : "\(mm):\(ss)"
  }
}

// MARK: - ContinuousClock

/// The start `ContinuousClock.Instant.milliseconds` counts from.
private let clockStart = ContinuousClock.now

extension ContinuousClock.Instant {
  /// Bloom's `ContinuousClock(milliseconds:)`: the instant `ms` milliseconds after an
  /// arbitrary start.
  public init(milliseconds ms: Double) { self = clockStart.advanced(by: .milliseconds(ms)) }

  /// Milliseconds since an arbitrary start (the same for every instant of a run).
  public var milliseconds: Double { clockStart.duration(to: self).milliseconds }

  /// How long since this instant.
  public var elapsed: Duration { ContinuousClock.now - self }
}

// MARK: - Calendar

extension Calendar {
  /// Bloom's `Calendar(utc:)`: the Gregorian calendar in UTC, or in the device's time zone.
  public init(utc: Bool) {
    self.init(identifier: .gregorian)
    self.timeZone = utc ? TimeZone(identifier: "UTC")! : .current
  }

  /// Whether the calendar's time zone is UTC.
  public var utc: Bool { timeZone.secondsFromGMT() == 0 && ["UTC", "GMT", "Etc/UTC", "Etc/GMT"].contains(timeZone.identifier) }

  /// The device's time zone (`Europe/Madrid`): Bloom's `Calendar.timeZone`, which Swift
  /// cannot declare beside Foundation's instance `timeZone`.
  public static var deviceTimeZone: String { TimeZone.current.identifier }

  /// The date of these fields in the calendar's time zone (`month` 1–12; fields overflow
  /// into the next, as JS's `new Date(y, m, d, …)`). Always Gregorian, as Bloom's is.
  public func date(year: Int, month: Int, day: Int, hour: Int = 0, minute: Int = 0, second: Int = 0) -> Date {
    let local = makeMilliseconds(year, month, day, hour, minute, second)
    return Date.fromMilliseconds(utcMilliseconds(fromLocal: local, in: timeZone))
  }

  /// Midnight at the start of `date`'s day.
  public func startOfDay(_ date: Date) -> Date {
    let c = dateParts(date.millisecondsSince1970, timeZone)
    return self.date(year: c.year, month: c.month, day: c.day)
  }

  /// Whether `a` and `b` fall on the same day.
  public func isSameDay(_ a: Date, _ b: Date) -> Bool { startOfDay(a) == startOfDay(b) }
}
