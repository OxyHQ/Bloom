import Foundation
import Testing
@testable import Bloom

private let utc = TimeZone(identifier: "UTC")!

@Suite struct Time {
  @Test func isoStringsAsToISOString() {
    for c in Fixtures.intl.iso {
      #expect(isoString(c.ms) == c.text, "\(c.ms)")
    }
    #expect(Date.fromMilliseconds(1_795_717_800_000).iso8601 == "2026-11-26T18:30:00.000Z")
    #expect(isoString(9e15) == "Invalid Date")
  }

  @Test func parsesAsDateParse() {
    for c in Fixtures.intl.parse {
      #expect(parseISOMilliseconds(c.text, timeZone: utc) == c.ms, "\(c.text)")
    }
    // A date and time without an offset is local time (here: UTC+1 in winter).
    let madrid = TimeZone(identifier: "Europe/Madrid")!
    #expect(parseISOMilliseconds("2026-01-10T10:00", timeZone: madrid) == parseISOMilliseconds("2026-01-10T09:00Z", timeZone: utc))
    #expect(Date.parse(iso8601: "2026-11-26T18:30:00Z")?.millisecondsSince1970 == 1_795_717_800_000)
    #expect(Date.parse(iso8601: "Nov 26 2026") == nil)
  }

  @Test func dateMembers() {
    let a = Date.fromMilliseconds(1000)
    let b = a.adding(.seconds(1.5))
    #expect(b.millisecondsSince1970 == 2500)
    #expect(a.duration(to: b) == .milliseconds(1500))
    #expect(a.isBefore(b) && b.isAfter(a))
    #expect(b.formatted(.iso8601) == "1970-01-01T00:00:02.500Z")
  }

  @Test func componentsAsJSGetters() {
    let d = Date.fromMilliseconds(Double(1_709_183_229_123))
    let c = d.components(utc: true)
    #expect(c == BloomDateComponents(year: 2024, month: 2, day: 29, hour: 5, minute: 7, second: 9, weekday: 5))
    let ny = dateParts(Date.fromMilliseconds(1_798_761_600_000).millisecondsSince1970, TimeZone(identifier: "America/New_York")!)
    #expect(ny == BloomDateComponents(year: 2026, month: 12, day: 31, hour: 19, minute: 0, second: 0, weekday: 5))
    let old = dateParts(-62_185_521_293_993, utc)
    #expect(old.year == -1 && old.month == 6 && old.day == 3)
  }

  @Test func calendar() {
    let cal = Calendar(utc: true)
    #expect(cal.utc)
    #expect(!Calendar(identifier: .gregorian).utc || TimeZone.current.secondsFromGMT() == 0)
    #expect(cal.date(year: 2026, month: 11, day: 26, hour: 18, minute: 30).iso8601 == "2026-11-26T18:30:00.000Z")
    #expect(cal.date(year: 2026, month: 13, day: 1).iso8601 == "2027-01-01T00:00:00.000Z")
    #expect(cal.date(year: 2026, month: 3, day: 0).iso8601 == "2026-02-28T00:00:00.000Z")
    let d = cal.date(year: 2026, month: 5, day: 4, hour: 13)
    #expect(cal.startOfDay(d).iso8601 == "2026-05-04T00:00:00.000Z")
    #expect(cal.isSameDay(d, cal.date(year: 2026, month: 5, day: 4, hour: 23, minute: 59)))
    #expect(!cal.isSameDay(d, cal.date(year: 2026, month: 5, day: 5)))
    var madrid = Calendar(identifier: .gregorian)
    madrid.timeZone = TimeZone(identifier: "Europe/Madrid")!
    #expect(madrid.date(year: 2026, month: 7, day: 1, hour: 12).iso8601 == "2026-07-01T10:00:00.000Z")
    #expect(!Calendar.deviceTimeZone.isEmpty)
  }

  @Test func durations() {
    #expect(Duration.milliseconds(300.0).milliseconds == 300)
    #expect(Duration.seconds(2.5).seconds == 2.5)
    #expect(Duration.minutes(1.5) == .seconds(90))
    #expect(Duration.hours(2) == .seconds(7200))
    #expect(Duration.days(1) == .seconds(86400))
    #expect(Duration(seconds: 1.25).milliseconds == 1250)
    #expect(Duration.seconds(1).plus(.milliseconds(500)) == .milliseconds(1500))
    #expect(Duration.seconds(2).times(1.5) == .seconds(3))
    #expect(Duration.zero.seconds == 0)
    #expect(Duration.seconds(65).clockText == "1:05")
    #expect(Duration.seconds(3723.9).clockText == "1:02:03")
    #expect(Duration.seconds(9).clockText == "0:09")
  }

  @Test func monotonicClock() async throws {
    let start = ContinuousClock.now
    try await Task.sleep(for: .milliseconds(15))
    #expect(start.elapsed >= .milliseconds(10))
    #expect(ContinuousClock.now.milliseconds > start.milliseconds)
    let at = ContinuousClock.Instant(milliseconds: 1234)
    #expect(Swift.abs(at.milliseconds - 1234) < 0.001)
  }

  @Test func dateInitializers() throws {
    #expect(Date(millisecondsSince1970: 1_795_717_800_000).iso8601 == "2026-11-26T18:30:00.000Z")
    #expect(try Date("2026-11-26T18:30:00.5Z", strategy: .iso8601).millisecondsSince1970 == 1_795_717_800_500)
    #expect(throws: DateParseError(text: "Nov 26 2026")) { try Date("Nov 26 2026", strategy: .iso8601) }
  }

  /// `formatted(date:time:)` as Intl writes the styles (Node's text); `.numeric` is the full-year date.
  @Test func dateAndTimeStyles() {
    let d = Date.fromMilliseconds(1_795_717_800_000)
    // Node's glue is ", "; Apple's ICU data glues a date and a time with " at " (recorded in IntlParity's differences).
    #expect(
      ["Nov 26, 2026, 6:30 PM", "Nov 26, 2026 at 6:30 PM"].contains(
        d.formatted(date: .abbreviated, time: .shortened, locale: "en-US", timeZone: "UTC")))
    #expect(d.formatted(date: .numeric, locale: "en-US", timeZone: "UTC") == "11/26/2026")
    #expect(d.formatted(date: .numeric, time: .standard, locale: "en-US", timeZone: "UTC") == "11/26/2026, 6:30:00 PM")
    #expect(d.formatted(date: .numeric, time: .shortened, locale: "en-US", timeZone: "UTC") == "11/26/2026, 6:30 PM")
    #expect(d.formatted(date: .long, locale: "en-US", timeZone: "UTC") == "November 26, 2026")
    #expect(d.formatted(date: .complete, locale: "en-US", timeZone: "UTC") == "Thursday, November 26, 2026")
    #expect(d.formatted(time: .shortened, locale: "en-US", timeZone: "UTC") == "6:30 PM")
    #expect(d.formatted(date: .omitted, time: .standard, locale: "en-US", timeZone: "UTC") == "6:30:00 PM")
    #expect(d.formatted(date: .numeric, locale: "de-DE", timeZone: "UTC") == "26.11.2026")
  }

  /// `.dateTime` and its fields as Intl writes the same options (Node's text).
  @Test func dateTimeFields() {
    let d = Date.fromMilliseconds(1_795_717_800_000)
    func en(_ f: DateFormat) -> String { d.formatted(f, locale: "en-US", timeZone: "UTC") }
    #expect(en(.dateTime.month().day(.twoDigits).year()) == "Nov 26, 2026")
    #expect(en(.dateTime.month(.abbreviated).day()) == "Nov 26")
    #expect(en(.dateTime.day().month(.abbreviated)) == "Nov 26")
    #expect(en(.dateTime.hour().minute()) == "6:30 PM")
    #expect(en(.dateTime.hour()) == "6 PM")
    #expect(en(.dateTime.hour(.twoDigits(amPM: .abbreviated)).minute(.twoDigits)) == "06:30 PM")
    #expect(en(.dateTime.hour(.defaultDigitsNoAMPM).minute(.twoDigits)) == "6:30")
    #expect(en(.dateTime.weekday(.wide).year().month(.wide).day()) == "Thursday, November 26, 2026")
    #expect(en(.dateTime.weekday()) == "Thu")
    #expect(en(.dateTime.month(.wide).year()) == "November 2026")
    #expect(en(.dateTime.year().month(.defaultDigits).day()) == "11/26/2026")
    #expect(en(.dateTime.year(.twoDigits).month(.twoDigits).day(.twoDigits)) == "11/26/26")
    #expect(en(.dateTime.year().month(.defaultDigits).day().hour().minute().second()) == "11/26/2026, 6:30:00 PM")
    #expect(en(.dateTime) == "11/26/2026, 6:30 PM")
    #expect(d.formatted(.dateTime.month(.abbreviated).day(), locale: "es-ES", timeZone: "UTC") == "26 nov")
    #expect(d.formatted(.dateTime.hour().minute(.twoDigits), locale: "es-ES", timeZone: "UTC") == "18:30")
    #expect(d.formatted(.dateTime.month(.wide).year(), locale: "de-DE", timeZone: "UTC") == "November 2026")
    // A style's locale is over `locale:`, and its hour cycle is the clock.
    let h23 = DateFormat.dateTime.hour().minute(.twoDigits).locale(BloomLocale(identifier: "en", hourCycle: .zeroToTwentyThree))
    #expect(d.formatted(h23, locale: "es-ES", timeZone: "UTC") == "18:30")
    let h12 = DateFormat.dateTime.hour(.twoDigits(amPM: .abbreviated)).minute(.twoDigits)
      .locale(BloomLocale(identifier: "", hourCycle: .oneToTwelve))
    #expect(d.formatted(h12, locale: "en-US", timeZone: "UTC") == "06:30 PM")
    #expect(d.formatted(.dateTime.month().day().locale(BloomLocale(identifier: "es-ES")), locale: "en-US", timeZone: "UTC") == "26 nov")
    #expect(d.formatted(.dateTime.locale(BloomLocale(identifier: "en-US")), timeZone: "UTC") == "11/26/2026")
    #expect(BloomLocale(identifier: "en", hourCycle: .oneToTwelve) != BloomLocale(identifier: "en"))
    // `.timeZone(_:)` names the zone `timeZone:` writes it in, as Intl's `timeZoneName` does.
    #expect(d.formatted(.dateTime.hour().minute(.twoDigits).timeZone(), locale: "en-US", timeZone: "America/New_York") == "1:30 PM EST")
    #expect(
      d.formatted(.dateTime.hour().minute(.twoDigits).timeZone(.localizedGMT(.short)), locale: "en-US", timeZone: "America/New_York")
        == "1:30 PM GMT-5")
  }

  @Test func patternEdits() {
    #expect(withHourLetter("h:mm a 'h'", "H") == "H:mm a 'h'")
    #expect(zoneSkeleton("short") == "z")
    #expect(zoneSkeleton("longGeneric") == "vvvv")
    #expect(zoneSkeleton("shortOffset") == "O")
    #expect(zoneSkeleton(nil) == "")
    #expect(withHourWidth("h:mm a", 2) == "hh:mm a")
    #expect(withHourWidth("HH:mm", 2) == "HH:mm")
    #expect(withoutDayPeriod("h:mm a") == "h:mm")
    #expect(withoutDayPeriod("a h:mm") == "h:mm")
    #expect(withoutDayPeriod("B h:mm 'at'") == "h:mm 'at'")
  }

  /// `.relativeTime`: Time.bloom's steps, no weeks; `.numeric` always writes the number.
  /// `.relativeTime(…, allowedFields:)`: the largest allowed unit reached, in whole units, never rounded up.
  @Test func relativeTimeAllowedFields() {
    let now = Date(timeIntervalSince1970: 1_800_000_000)
    func ago(_ seconds: Double, _ fields: [RelativeField] = [.minute, .hour, .day]) -> String {
      now.addingTimeInterval(-seconds).formatted(.relativeTime(presentation: .named, allowedFields: fields), locale: "en", now: now)
    }
    #expect(now.addingTimeInterval(-3000).formatted(.relativeTime(presentation: .named), locale: "en", now: now) == "1 hour ago")
    #expect(ago(3000) == "50 minutes ago")
    #expect(ago(110 * 60) == "1 hour ago")
    #expect(ago(9 * 86400) == "9 days ago")
    #expect(ago(30) == "this minute")
  }

  @Test func relativeTime() {
    let now = Date.fromMilliseconds(1_795_717_800_000)
    func rel(_ seconds: Double, _ p: RelativePresentation, _ u: RelativeUnitsStyle = .wide, _ locale: String = "en-US") -> String {
      now.adding(.seconds(seconds)).formatted(.relativeTime(presentation: p, unitsStyle: u), locale: locale, now: now)
    }
    #expect(rel(-8 * 86400, .numeric) == "8 days ago")
    #expect(rel(-8 * 86400, .named) == "8 days ago")
    #expect(rel(-86400, .named, .abbreviated) == "yesterday")
    #expect(rel(-86400, .numeric, .abbreviated) == "1 day ago")
    #expect(rel(-180, .named, .abbreviated) == "3 min. ago")
    #expect(rel(-180, .named, .narrow) == "3m ago")
    #expect(rel(-10, .named) == "now")
    #expect(rel(-10, .numeric) == "in 0 seconds")
    #expect(rel(-2 * 3600, .numeric, .abbreviated, "es-ES") == "hace 2 h")
    #expect(rel(60 * 86400, .named) == "in 2 months")
    #expect(rel(-400 * 86400, .named, .abbreviated) == "last yr.")
    #expect(formatRelativeNumeric(-1, "day", "en-US", "long") == "1 day ago")
  }

  /// The generated apps' calls, as the Swift backend writes them: each must compile and reach
  /// Bloom's `formatted` (Intl's text), not Foundation's overloads of the same spelling (only
  /// `formatted(date:time:)` with those two alone reaches Foundation's: Renames.swift). Bloom's
  /// text never has U+202F, Foundation's English hours do; `""` (the preferred locale) is not
  /// compared, since other suites set it while this one runs.
  @Test func callSitesReachBloom() {
    let at = Date.fromMilliseconds(1_795_717_800_000)
    #expect(at.formatted(.iso8601) == "2026-11-26T18:30:00.000Z")
    #expect(at.formatted(.relative, now: at) == "now")
    #expect(at.formatted(.abbreviated, now: at) == "now")
    #expect(!at.formatted(.dateTime.year().month(.defaultDigits).day().hour().minute().second()).contains("\u{202F}"))
    #expect(!at.formatted(.dateTime.hour().minute(.twoDigits)).contains("\u{202F}"))
    #expect(!at.formatted(date: .numeric, time: .standard, locale: "").contains("\u{202F}"))
    let locale = BloomLocale(identifier: "en-US")
    #expect(at.formatted(DateFormat.dateTime.month().day(.twoDigits).year(), locale: locale.identifier, timeZone: "UTC") == "Nov 26, 2026")
    _ = at.formatted(DateFormat.dateTime.hour(.twoDigits(amPM: .abbreviated)).minute(.twoDigits).locale(BloomLocale(identifier: "", hourCycle: .oneToTwelve)))
    _ = at.formatted(.relativeTime(presentation: .named, unitsStyle: .abbreviated), now: at)
    _ = at.formatted(date: .long, locale: "en-US", timeZone: "UTC")
    _ = at.formatted(date: .numeric)
    _ = at.formatted(DateFormat.relative)
    _ = at.formatted(.dateTime.month(.abbreviated).day())
    _ = at.formatted(.dateTime.day().month(.wide).year())
    _ = at.formatted(.dateTime.weekday(.abbreviated))
    _ = at.formatted(thisYear(at) ? DateFormat.dateTime.month(.abbreviated).day().hour().minute(.twoDigits) : DateFormat.dateTime.year())
    _ = try? Date("2026-11-26T00:00:00Z", strategy: .iso8601)
  }

  private func thisYear(_ d: Date) -> Bool { d.components().year == 2026 }

  @Test func abbreviatedAsTimelines() {
    let now = Date.fromMilliseconds(1_795_717_800_000)
    for c in Fixtures.intl.abbreviated {
      let date = now.adding(.seconds(c.seconds))
      #expect(date.formatted(.abbreviated, locale: "en-US", now: now) == c.text, "\(c.seconds)")
    }
  }
}
