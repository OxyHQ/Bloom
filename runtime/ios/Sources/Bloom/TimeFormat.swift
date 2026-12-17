// Dates and relative times written for a locale, as the JS runtime writes them with
// `Intl.DateTimeFormat` and `Intl.RelativeTimeFormat` (both ICU underneath), and Android with
// `android.icu` (TimeExterns.kt).
//
// - Date styles: ICU's date/time styles through `DateFormatter` (on Linux, ICU's `udat` itself,
//   V8's path). Both styles `omitted` is Intl's default, the `yMd` skeleton; the date `numeric`
//   is the full-year numeric date (`yMd`, and `jmm`, `ss`, `z` for the time), as Swift writes it.
// - Date fields (`.dateTime.month().day()`): the fields as an ICU skeleton, its best pattern for
//   the locale (`DateFormatter.dateFormat(fromTemplate:)`, `udatpg` on Linux), as V8 builds one
//   from Intl's options.
// - Relative times: `RelativeDateTimeFormatter` on Apple platforms; on Linux, where
//   swift-corelibs-foundation has none, ICU's `ureldatefmt` itself (Foundation's ICU,
//   `_FoundationICU`), which is what V8's `Intl.RelativeTimeFormat` calls.
//
// The strings match when the ICU/CLDR data match: Node, Apple and the Swift toolchain each
// ship their own (`Tests/BloomTests/IntlParityTests.swift` lists where they differ).
import Foundation

#if !canImport(Darwin) && canImport(_FoundationICU)
import _FoundationICU
#endif

/// A formatter, shared by every call with the same settings (configured once, then only read).
private final class FormatterBox<F>: @unchecked Sendable {
  let formatter: F
  init(_ formatter: F) { self.formatter = formatter }
}

private let dateFormatters = Locked([String: FormatterBox<DateFormatter>]())

/// The locale tag a format is written in: `tag`, or the preferred one (`Locale.prefer`, else the
/// device's) for `""`, as the web's `locale || preferredLocale()` and Android's `formattingLocale`.
func formattingLocale(_ tag: String) -> String { tag.isEmpty ? preferredLocale() : tag }

/// The locale `identifier` names (BCP 47, `es-ES`), or the preferred one for `""`.
func foundationLocale(_ identifier: String) -> Foundation.Locale {
  Foundation.Locale(identifier: formattingLocale(identifier))
}

/// The zone `timeZone` names (`""`: the device's). Foundation canonicalizes "UTC" to "GMT",
/// which changes the localized zone name, so "UTC" is read as `Etc/UTC`.
private func formatterZone(_ timeZone: String) -> TimeZone {
  let zone = timeZone == "UTC" ? "Etc/UTC" : timeZone
  return zone.isEmpty ? .current : (TimeZone(identifier: zone) ?? .current)
}

private func formatterStyle(_ style: String) -> DateFormatter.Style {
  switch style {
  case "short": return .short
  case "medium": return .medium
  case "long": return .long
  case "full": return .full
  default: return .none
  }
}

/// V8 writes U+202F (CLDR 42's space before "PM") as a plain space, for the web's sake.
private func plainSpaces(_ text: String) -> String { text.replacingOccurrences(of: "\u{202F}", with: " ") }

/// `Intl.DateTimeFormat(locale, { dateStyle, timeStyle, timeZone }).format(ms)`: a date style is
/// `omitted`, `numeric` (the full-year numeric date: Swift's `.numeric`, runtime.ts's fields),
/// `short`, `medium`, `long` or `full`; a time style `omitted`, `short`, `medium` or `long`;
/// `timeZone` `""` is the device's.
func formatDate(_ ms: Double, _ locale: String, _ date: String, _ time: String, _ timeZone: String) -> String {
  if date == "numeric" {
    // Android's skeleton for runtime.ts's `year`, `month`, `day` (+ `hour`, `minute: 2-digit`,
    // `second: 2-digit`, `timeZoneName: short`).
    var skeleton = "yMd"
    if time != "omitted" {
      skeleton += "jmm"
      if time != "short" { skeleton += "ss" }
      if time == "long" { skeleton += "z" }
    }
    return plainSpaces(formatSkeleton(ms, formattingLocale(locale), skeleton, timeZone) { $0 })
  }
  if date == "omitted" && time == "omitted" {
    return plainSpaces(formatSkeleton(ms, formattingLocale(locale), "yMd", timeZone) { $0 })
  }
  return plainSpaces(platformFormatDate(ms, formattingLocale(locale), date, time, timeZone))
}

/// `Intl.DateTimeFormat(locale, fields).format(ms)` with Intl's field options (`year`,
/// `month`, `day`, `weekday`, `hour`, `minute`, `second`: `numeric`, `2-digit`, `short`, `long`,
/// `narrow`), and the standard library's three keys, as runtime.ts's `formatDateFields` and
/// Android's read them: `locale` (`DateFormat.locale(_:)`) over `locale` when it names one,
/// `hourCycle` (`h11`/`h12`/`h23`/`h24`) as the hour's letter (`K`/`h`/`H`/`k`, else the
/// locale's `j`), and `amPM: "omitted"` as the pattern with no day period nor the space that set
/// it apart (a 24-hour cycle has none either).
func formatDateFields(_ ms: Double, _ locale: String, _ options: [String: String], _ timeZone: String) -> String {
  var skeleton = ""
  func digits(_ field: Character, _ style: String?) {
    switch style {
    case nil: break
    case "2-digit": skeleton.append(field); skeleton.append(field)
    default: skeleton.append(field)
    }
  }
  func names(_ field: Character, _ style: String?) {
    switch style {
    case "numeric": skeleton.append(field)
    case "2-digit": skeleton += String(repeating: field, count: 2)
    case "short": skeleton += String(repeating: field, count: 3)
    case "long": skeleton += String(repeating: field, count: 4)
    case "narrow": skeleton += String(repeating: field, count: 5)
    default: break
    }
  }
  let hour: Character
  switch options["hourCycle"] {
  case "h11": hour = "K"
  case "h12": hour = "h"
  case "h23": hour = "H"
  case "h24": hour = "k"
  default: hour = "j"
  }
  names("E", options["weekday"].map { $0 == "numeric" || $0 == "2-digit" ? "short" : $0 })
  digits("y", options["year"])
  names("M", options["month"])
  digits("d", options["day"])
  digits(hour, options["hour"])
  digits("m", options["minute"])
  digits("s", options["second"])
  // Intl with no field options writes the numeric date (`.dateTime.locale(_:)` alone); a zone's name alone does not change that.
  if skeleton.isEmpty { skeleton = "yMd" }
  skeleton += zoneSkeleton(options["timeZoneName"])
  let styleLocale = options["locale"] ?? ""
  let tag = formattingLocale(styleLocale.isEmpty ? locale : styleLocale)
  let twoDigitHour = options["hour"] == "2-digit"
  let dropPeriod = options["amPM"] == "omitted" || hour == "H" || hour == "k"
  let text = formatSkeleton(ms, tag, skeleton, timeZone) { best in
    // A two-digit hour keeps its width ("06:30 PM", as Intl writes it: V8 asks ICU's generator to
    // match the hour's length), which the best pattern narrows.
    var pattern = twoDigitHour ? withHourWidth(best, 2) : best
    // ICU picks the locale's own hour letter for `h`/`K`; Intl's `hourCycle` overrides it, as V8 does.
    if hour != "j" { pattern = withHourLetter(pattern, hour) }
    if dropPeriod { pattern = withoutDayPeriod(pattern) }
    return pattern
  }
  return plainSpaces(text)
}

/// The skeleton letters of Intl's `timeZoneName` (`DateFormat.timeZone(_:)`): the specific name (`z`, `zzzz`: "CEST"), the
/// generic one (`v`, `vvvv`: "CET") or the GMT offset (`O`, `OOOO`: "GMT+2"), as V8 asks ICU for them; none for no name.
func zoneSkeleton(_ name: String?) -> String {
  switch name {
  case "short": return "z"
  case "long": return "zzzz"
  case "shortGeneric": return "v"
  case "longGeneric": return "vvvv"
  case "shortOffset": return "O"
  case "longOffset": return "OOOO"
  default: return ""
  }
}

/// An ICU pattern with every hour field (`h`, `H`, `k`, `K`) written with `letter`; quoted text kept.
func withHourLetter(_ pattern: String, _ letter: Character) -> String {
  var quoted = false
  return String(
    pattern.map { c -> Character in
      if c == "'" { quoted.toggle() }
      return !quoted && "hHkK".contains(c) ? letter : c
    })
}

/// An ICU pattern with every hour field `width` letters long ("h:mm a" is "hh:mm a"); quoted text kept.
func withHourWidth(_ pattern: String, _ width: Int) -> String {
  var out = ""
  var quoted = false
  let chars = Array(pattern)
  var i = 0
  while i < chars.count {
    let c = chars[i]
    if c == "'" { quoted.toggle() }
    if !quoted && "hHkK".contains(c) {
      var j = i
      while j < chars.count && chars[j] == c { j += 1 }
      out += String(repeating: c, count: Swift.max(width, j - i))
      i = j
      continue
    }
    out.append(c)
    i += 1
  }
  return out
}

/// An ICU pattern without its day period (`a`, `b`, `B`) and the whitespace that set it apart
/// ("h:mm a" is "h:mm", "a h:mm" is "h:mm"); quoted text is kept as it is.
func withoutDayPeriod(_ pattern: String) -> String {
  var out = ""
  var quoted = false
  let chars = Array(pattern)
  var i = 0
  while i < chars.count {
    let c = chars[i]
    if c == "'" {
      quoted.toggle()
      out.append(c)
    } else if !quoted && (c == "a" || c == "b" || c == "B") {
      // The period and the spaces after it; the spaces before it go below.
      while i + 1 < chars.count && chars[i + 1] == c { i += 1 }
      while i + 1 < chars.count && chars[i + 1].isWhitespace { i += 1 }
      while let last = out.last, last.isWhitespace { out.removeLast() }
    } else {
      out.append(c)
    }
    i += 1
  }
  return out.trimmingCharacters(in: .whitespaces)
}

/// `ms` in the best pattern ICU has for `skeleton` in `locale` (a BCP 47 tag), once `adjust` has
/// changed it, in `timeZone` (`""`: the device's).
private func formatSkeleton(
  _ ms: Double, _ locale: String, _ skeleton: String, _ timeZone: String, _ adjust: (String) -> String
) -> String {
  let loc = Foundation.Locale(identifier: locale)
  let pattern = adjust(bestPattern(skeleton, locale) ?? skeleton)
  let key = "pattern|\(locale)|\(pattern)|\(timeZone)"
  let box = dateFormatters.withLock { cache -> FormatterBox<DateFormatter> in
    if let found = cache[key] { return found }
    let f = DateFormatter()
    f.locale = loc
    f.timeZone = formatterZone(timeZone)
    f.dateFormat = pattern
    let made = FormatterBox(f)
    cache[key] = made
    return made
  }
  return box.formatter.string(from: Date.fromMilliseconds(ms))
}

private let bestPatterns = Locked([String: String]())

/// ICU's best pattern for `skeleton` in `locale`: `DateFormatter.dateFormat(fromTemplate:)` on
/// Apple platforms, `udatpg_getBestPattern` on Linux (V8's call).
private func bestPattern(_ skeleton: String, _ locale: String) -> String? {
  let key = "\(locale)|\(skeleton)"
  if let found = bestPatterns.withLock({ $0[key] }) { return found }
  #if !canImport(Darwin) && canImport(_FoundationICU)
  var status = U_ZERO_ERROR
  guard let generator = swift_udatpg_open(icuLocale(locale), &status) else { return nil }
  defer { swift_udatpg_close(generator) }
  let chars = Array(skeleton.utf16)
  guard let pattern = icuString({ buffer, capacity, s in
    swift_udatpg_getBestPattern(generator, chars, Int32(chars.count), buffer, capacity, &s)
  }) else { return nil }
  #else
  guard let pattern = DateFormatter.dateFormat(fromTemplate: skeleton, options: 0, locale: Foundation.Locale(identifier: locale)) else {
    return nil
  }
  #endif
  bestPatterns.withLock { $0[key] = pattern }
  return pattern
}

private func platformFormatDate(_ ms: Double, _ locale: String, _ date: String, _ time: String, _ timeZone: String) -> String {
  #if !canImport(Darwin) && canImport(_FoundationICU)
  return icuFormatDate(ms, locale, date, time, timeZone)
  #else
  let key = "style|\(locale)|\(date)|\(time)|\(timeZone)"
  let box = dateFormatters.withLock { cache -> FormatterBox<DateFormatter> in
    if let found = cache[key] { return found }
    let f = DateFormatter()
    f.locale = Foundation.Locale(identifier: locale)
    f.timeZone = formatterZone(timeZone)
    f.dateStyle = formatterStyle(date)
    f.timeStyle = formatterStyle(time)
    let made = FormatterBox(f)
    cache[key] = made
    return made
  }
  return box.formatter.string(from: Date.fromMilliseconds(ms))
  #endif
}

#if !canImport(Darwin) && canImport(_FoundationICU)
/// An ICU object, closed with its owner.
private final class ICUHandle: @unchecked Sendable {
  typealias Pointer = UnsafeMutablePointer<UDateFormat?>
  let pointer: Pointer
  private let close: (Pointer) -> Void
  init(_ pointer: Pointer, close: @escaping (Pointer) -> Void) {
    self.pointer = pointer
    self.close = close
  }
  deinit { close(pointer) }
}

private let icuDateFormats = Locked([String: ICUHandle]())
private let icuLock = NSLock()

/// The ICU locale ID of a BCP 47 tag (`es-ES` is `es_ES`), the preferred one's for `""`.
func icuLocale(_ tag: String) -> String {
  let bcp = formattingLocale(tag)
  var buffer = [CChar](repeating: 0, count: 157)
  var status = U_ZERO_ERROR
  let n = swift_uloc_forLanguageTag(bcp, &buffer, Int32(buffer.count), nil, &status)
  guard status.rawValue <= 0, n > 0 else { return bcp }
  return String(decoding: buffer.prefix(Int(n)).map { UInt8(bitPattern: $0) }, as: UTF8.self)
}

/// What ICU writes into a buffer, grown once when it was too small.
private func icuString(_ write: (UnsafeMutablePointer<UChar>, Int32, inout UErrorCode) -> Int32) -> String? {
  var buffer = [UChar](repeating: 0, count: 256)
  var status = U_ZERO_ERROR
  var n = write(&buffer, Int32(buffer.count), &status)
  if status == U_BUFFER_OVERFLOW_ERROR {
    buffer = [UChar](repeating: 0, count: Int(n) + 1)
    status = U_ZERO_ERROR
    n = write(&buffer, Int32(buffer.count), &status)
  }
  guard status.rawValue <= 0 else { return nil }
  return String(decoding: buffer[0..<Int(n)], as: UTF16.self)
}

private func icuStyle(_ style: String) -> UDateFormatStyle {
  switch style {
  case "short": return UDAT_SHORT
  case "medium": return UDAT_MEDIUM
  case "long": return UDAT_LONG
  case "full": return UDAT_FULL
  default: return UDAT_NONE
  }
}

/// V8's own path: `DateFormat::createDateTimeInstance(dateStyle, timeStyle)`.
private func icuFormatDate(_ ms: Double, _ locale: String, _ date: String, _ time: String, _ timeZone: String) -> String {
  let zone = Array((timeZone.isEmpty ? TimeZone.current.identifier : timeZone).utf16)
  let key = "\(locale)|\(date)|\(time)|\(timeZone)"
  let handle = icuDateFormats.withLock { cache -> ICUHandle? in
    if let found = cache[key] { return found }
    let id = icuLocale(locale)
    var status = U_ZERO_ERROR
    let made = swift_udat_open(icuStyle(time), icuStyle(date), id, zone, Int32(zone.count), nil, 0, &status)
    guard let made, status.rawValue <= 0 else { return nil }
    let h = ICUHandle(made, close: { swift_udat_close($0) })
    cache[key] = h
    return h
  }
  guard let handle else { return isoString(ms) }
  icuLock.lock()
  defer { icuLock.unlock() }
  return icuString { buffer, capacity, status in swift_udat_format(handle.pointer, ms, buffer, capacity, nil, &status) } ?? isoString(ms)
}
#endif

/// `Intl.RelativeTimeFormat(locale, { numeric: "auto", style }).format(value, unit)`: `unit`
/// is `second`, `minute`, `hour`, `day`, `week`, `month` or `year`; `style` `long`, `short`
/// or `narrow`. "yesterday", "in 3 minutes".
func formatRelative(_ value: Double, _ unit: String, _ locale: String, _ style: String) -> String {
  relativeFormat(value, unit, locale, style, numeric: false)
}

/// `formatRelative` always with the number (`numeric: "always"`): "1 day ago", never "yesterday".
func formatRelativeNumeric(_ value: Double, _ unit: String, _ locale: String, _ style: String) -> String {
  relativeFormat(value, unit, locale, style, numeric: true)
}

private func relativeFormat(_ value: Double, _ unit: String, _ locale: String, _ style: String, numeric: Bool) -> String {
  #if canImport(Darwin)
  let f = RelativeDateTimeFormatter()
  f.locale = foundationLocale(locale)
  f.dateTimeStyle = numeric ? .numeric : .named
  f.unitsStyle = style == "short" ? .short : style == "narrow" ? .abbreviated : .full
  // A component of `value` (an integer: Bloom rounds first).
  let n = clampedInt(value)
  var parts = DateComponents()
  switch unit {
  case "second": parts.second = n
  case "minute": parts.minute = n
  case "hour": parts.hour = n
  case "day": parts.day = n
  case "week": parts.weekOfMonth = n
  case "month": parts.month = n
  default: parts.year = n
  }
  return f.localizedString(from: parts)
  #elseif canImport(_FoundationICU)
  let units: [String: URelativeDateTimeUnit] = [
    "second": UDAT_REL_UNIT_SECOND, "minute": UDAT_REL_UNIT_MINUTE, "hour": UDAT_REL_UNIT_HOUR,
    "day": UDAT_REL_UNIT_DAY, "week": UDAT_REL_UNIT_WEEK, "month": UDAT_REL_UNIT_MONTH, "year": UDAT_REL_UNIT_YEAR,
  ]
  let icuStyle = style == "short" ? UDAT_STYLE_SHORT : style == "narrow" ? UDAT_STYLE_NARROW : UDAT_STYLE_LONG
  var status = U_ZERO_ERROR
  guard let f = swift_ureldatefmt_open(icuLocale(locale), nil, icuStyle, UDISPCTX_CAPITALIZATION_NONE, &status), status.rawValue <= 0
  else {
    return stringOfNumber(value) + " " + unit
  }
  defer { swift_ureldatefmt_close(f) }
  let u = units[unit] ?? UDAT_REL_UNIT_YEAR
  return icuString { buffer, capacity, s in
    numeric
      ? swift_ureldatefmt_formatNumeric(f, value, u, buffer, capacity, &s)
      : swift_ureldatefmt_format(f, value, u, buffer, capacity, &s)
  } ?? stringOfNumber(value) + " " + unit
  #else
  return stringOfNumber(value) + " " + unit
  #endif
}
