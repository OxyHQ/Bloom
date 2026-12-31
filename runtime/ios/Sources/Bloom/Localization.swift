// Bloom (i18n): `String.localized`, the catalogs `bloom build` registers, plural rules and
// Bloom's `Locale`, as the TS runtime does them: a key's string in the preferred locale, else its
// language's, else English's, else the key; `{name}`s replaced from `args`, and the plural form
// of `count` by CLDR's rules (`PluralRules.swift`).
import Foundation

/// Bloom's `Locale`: a language and region as BCP 47 writes it (`en`, `es-ES`, `pt-BR`), and the
/// locale strings are shown in. (Foundation's `Locale.current` is the device's and its
/// `languageCode` is optional; Bloom's `current` honours `prefer(_:)`.)
public struct BloomLocale: Equatable, Hashable, Sendable, Codable {
  public let identifier: String
  /// The clock its times are written in: the language's own (`nil`), or a `HourCycle`.
  public let hourCycle: HourCycle?

  public init(identifier: String, hourCycle: HourCycle? = nil) {
    self.identifier = identifier
    self.hourCycle = hourCycle
  }

  /// The hours of a clock (Swift's `Locale.HourCycle`; Intl's `hourCycle`): `.oneToTwelve` is
  /// "6:30 PM" in every language, `.zeroToTwentyThree` "18:30".
  public enum HourCycle: String, Sendable, Hashable, Codable, CaseIterable {
    /// 0 to 11, with the AM/PM (Intl's `h11`).
    case zeroToEleven
    /// 1 to 12, with the AM/PM (Intl's `h12`).
    case oneToTwelve
    /// 0 to 23 (Intl's `h23`).
    case zeroToTwentyThree
    /// 1 to 24 (Intl's `h24`).
    case oneToTwentyFour

    /// Intl's name of the cycle.
    var intlName: String {
      switch self {
      case .zeroToEleven: "h11"
      case .oneToTwelve: "h12"
      case .zeroToTwentyThree: "h23"
      case .oneToTwentyFour: "h24"
      }
    }
  }

  /// The locale strings are shown in: the one set with `prefer`, else the device's.
  public static var current: BloomLocale { BloomLocale(identifier: preferredLocale()) }

  /// Shows strings in `locale` from now on (a language setting in the app).
  public static func prefer(_ locale: BloomLocale) { localization.withLock { $0.preferred = locale.identifier.isEmpty ? nil : locale.identifier } }

  /// The language part (`es` of `es-ES`).
  public var languageCode: String { identifier.split("-").first ?? identifier }

  /// The region part (`ES` of `es-ES`), or `none`.
  public var regionCode: String? { identifier.split("-").at(1) }

  /// The CLDR plural category of `n` here: `zero`, `one`, `two`, `few`, `many` or `other`.
  public func pluralCategory(_ n: Double) -> String { Bloom.pluralCategory(n, identifier) }

  /// The name of the region `code` (an ISO 3166-1 alpha-2 code, `ES`, or a UN M.49 one, `419`) in
  /// this locale's language (`es` names `DE` "Alemania"): Foundation's
  /// `Locale.localizedString(forRegionCode:)`, as the web's `Intl.DisplayNames` answers it. `nil`
  /// for a code that names no region (the caller shows the code).
  public func localizedString(forRegionCode code: String) -> String? {
    let region = code.uppercased()
    let alpha = region.count == 2 && region.allSatisfy { $0.isASCII && $0.isLetter }
    let numeric = region.count == 3 && region.allSatisfy { $0.isASCII && $0.isNumber }
    guard alpha || numeric else { return nil }
    let locale = identifier.isEmpty ? Foundation.Locale.current : foundationLocale
    guard let name = locale.localizedString(forRegionCode: region), !name.isEmpty, name != region else { return nil }
    return name
  }

  /// The name of the currency `code` (an ISO 4217 code: `EUR`) in this locale's language: Foundation's
  /// `Locale.localizedString(forCurrencyCode:)`, as the web's `Intl.DisplayNames` answers it. `nil` for a code that names no
  /// currency (the caller shows the code).
  public func localizedString(forCurrencyCode code: String) -> String? {
    let currency = code.uppercased()
    guard currency.count == 3, currency.allSatisfy({ $0.isASCII && $0.isLetter }) else { return nil }
    let locale = identifier.isEmpty ? Foundation.Locale.current : foundationLocale
    guard let name = locale.localizedString(forCurrencyCode: currency), !name.isEmpty, name != currency else { return nil }
    return name
  }

  /// The locale as Foundation's.
  public var foundationLocale: Foundation.Locale { Foundation.Locale(identifier: identifier) }
}

/// The name `Locale.HourCycle` had before types nested.
@available(*, deprecated, renamed: "BloomLocale.HourCycle")
public typealias HourCycle = BloomLocale.HourCycle

private struct Localization {
  var preferred: String?
  var catalogs: [String: OrderedDictionary<String, JSONValue>] = [:]
}

private let localization = Locked(Localization())

/// The device's locale, as BCP 47 (`en-US`).
func deviceLocale() -> String {
  let id = Foundation.Locale.current.identifier(.bcp47)
  return id.isEmpty || id == "und" ? "en-US" : id
}

/// The preferred locale (`Locale.prefer`), else the device's.
func preferredLocale() -> String { localization.withLock { $0.preferred } ?? deviceLocale() }

/// A word every app's controls say, in every language Bloom ships (`runtime/assets/strings.json`, registered under `bloom.` in the
/// languages the app ships): `String.common(.cancel)`. The standard library's `CommonString` (`Localization.bloom`).
public enum CommonString: String, Sendable, Hashable, CaseIterable {
  case back
  case cancel
  case close
  case retry
  case done
  case save
  case delete
  case edit
  case share
  case more
  case remove
  case search
  case send
  case copy
  case add
  case ok
  case next
  case loading
  case failed
  case noResults
  case loadMore
  case expand
  case copied
  case showPassword
  case hidePassword
  case clearSearch
  case menu
  case notifications
  case breadcrumb
  case showMore
  case showCountMore
  case dismissDialog
  case dismissName
  case todo
  case typing
  case photo
  case albumOfPhotos
  case photoOfCount
  case reorderName
  case resizePanels
  case moreCount
  case sidebar
  case collapseSidebar
  case expandSidebar
  case closeSidebar
  case mode
  case switchTo
  case nameMenu
  case closeMenu
  case closeMediaViewer
  case previousItem
  case nextItem
  case live

  /// Its English, where no catalog has it.
  var english: String {
    switch self {
    case .back: return "Back"
    case .cancel: return "Cancel"
    case .close: return "Close"
    case .retry: return "Try again"
    case .done: return "Done"
    case .save: return "Save"
    case .delete: return "Delete"
    case .edit: return "Edit"
    case .share: return "Share"
    case .more: return "More"
    case .remove: return "Remove"
    case .search: return "Search"
    case .send: return "Send"
    case .copy: return "Copy"
    case .add: return "Add"
    case .ok: return "OK"
    case .next: return "Next"
    case .loading: return "Loading…"
    case .failed: return "Something went wrong"
    case .noResults: return "No results"
    case .loadMore: return "Load more"
    case .expand: return "Expand"
    case .copied: return "Copied"
    case .showPassword: return "Show password"
    case .hidePassword: return "Hide password"
    case .clearSearch: return "Clear search query"
    case .menu: return "Menu"
    case .notifications: return "Notifications"
    case .breadcrumb: return "Breadcrumb"
    case .showMore: return "Show more"
    case .showCountMore: return "Show {count} more"
    case .dismissDialog: return "Dismiss dialog"
    case .dismissName: return "Dismiss {name}"
    case .todo: return "To do"
    case .typing: return "Typing"
    case .photo: return "Photo"
    case .albumOfPhotos: return "Album of {count} photos"
    case .photoOfCount: return "Photo {index} of {count}"
    case .reorderName: return "Reorder {name}"
    case .resizePanels: return "Resize panels"
    case .moreCount: return "{count} more"
    case .sidebar: return "Sidebar"
    case .collapseSidebar: return "Collapse sidebar"
    case .expandSidebar: return "Expand sidebar"
    case .closeSidebar: return "Close sidebar"
    case .mode: return "Mode"
    case .switchTo: return "Switch to {label}"
    case .nameMenu: return "{name} menu"
    case .closeMenu: return "Close menu"
    case .closeMediaViewer: return "Close media viewer"
    case .previousItem: return "Previous item"
    case .nextItem: return "Next item"
    case .live: return "LIVE"
    }
  }
}

extension String {
  /// `word` in the current locale (English where Bloom has no translation), the `{name}`s of a word that has them
  /// (`.switchTo`'s `{label}`) replaced from `args`.
  public static func common(_ word: CommonString, args: OrderedDictionary<String, String> = [:]) -> String {
    localize("bloom.\(word.rawValue)", args, nil, nil, word.english)
  }
}

/// Registers a catalog (`bloom build` registers the package's own at startup): an object of
/// keys to strings, or to plural forms by CLDR category.
public func registerLocalizations(_ locale: String, _ catalog: JSONValue) {
  localization.withLock { $0.catalogs[locale] = catalog.objectValue ?? [:] }
}

extension String {
  /// The string for `key` in the current locale, `{name}`s replaced from `args` and the plural
  /// form chosen by `count` (`{count}` replaced too); `key` itself when missing. (Bloom's
  /// `String(localized:)`; Foundation's `String(localized:)` initializer is its own.)
  public static func localized(
    _ key: String, args: OrderedDictionary<String, String> = [:], count: Double? = nil, locale: String? = nil,
    defaultValue: String? = nil
  ) -> String {
    localize(key, args, count, locale, defaultValue)
  }

  /// `String(localized: "feed.title", locale: locale)`, as Bloom writes it: the catalogs' string (Foundation's
  /// `String(localized:)` reads the bundle's strings files, which a Bloom app does not have).
  public init(localized key: String, args: OrderedDictionary<String, String> = [:], locale: String? = nil, defaultValue: String? = nil) {
    self = localize(key, args, nil, locale, defaultValue)
  }

  /// The plural form `count` chooses (`String(localized: "feed.count", count: posts.count)`).
  public init(
    localized key: String, args: OrderedDictionary<String, String> = [:], count: Double, locale: String? = nil,
    defaultValue: String? = nil
  ) {
    self = localize(key, args, count, locale, defaultValue)
  }

  /// `String(localized: key, count: n, args: …)`: the labels in that order too.
  public init(
    localized key: String, count: Int, args: OrderedDictionary<String, String>, locale: String? = nil, defaultValue: String? = nil
  ) {
    self = localize(key, args, Double(count), locale, defaultValue)
  }

  public init(
    localized key: String, count: Double, args: OrderedDictionary<String, String>, locale: String? = nil, defaultValue: String? = nil
  ) {
    self = localize(key, args, count, locale, defaultValue)
  }

  /// The plural form an integer `count` chooses.
  public init(
    localized key: String, args: OrderedDictionary<String, String> = [:], count: Int, locale: String? = nil,
    defaultValue: String? = nil
  ) {
    self = localize(key, args, Double(count), locale, defaultValue)
  }
}

private func lookup(_ key: String, _ locale: String) -> JSONValue? {
  localization.withLock { state in
    if let exact = state.catalogs[locale]?[key] { return exact }
    let language = locale.split("-").first ?? locale
    if let general = state.catalogs[language]?[key] { return general }
    return state.catalogs["en"]?[key]
  }
}

/// The runtime's `localize`.
func localize(
  _ given: String, _ args: OrderedDictionary<String, String>, _ count: Double?, _ wanted: String? = nil,
  _ defaultValue: String? = nil
) -> String {
  let locale = wanted.flatMap { $0.isEmpty ? nil : $0 } ?? preferredLocale()
  // A package's key under its name (`OxyServices::notifications.title`, the compiler's for a package's own strings): its entry there
  // (the package's own where an app's entry of the same key replaced it), else the key alone.
  let table = given.range(of: "::")
  let key = table.map { String(given[$0.upperBound...]) } ?? given
  let text: String
  switch lookup(given, locale) ?? (table == nil ? nil : lookup(key, locale)) {
  case nil:
    text = defaultValue ?? key
  case .string(let s)?:
    text = s
  case .object(let forms)?:
    let category = count.map { pluralCategory($0, locale) } ?? "other"
    text = forms[category]?.stringValue ?? forms["other"]?.stringValue ?? key
  default:
    text = key
  }
  // `{name}` → args[name] (or the count), else kept as written.
  var out = ""
  var rest = Substring(text)
  while let open = rest.firstIndex(of: "{") {
    out += rest[..<open]
    let after = rest[rest.index(after: open)...]
    let name = after.prefix { $0.isASCII && ($0.isLetter || $0.isNumber || $0 == "_") }
    guard !name.isEmpty, name.endIndex < after.endIndex, after[name.endIndex] == "}" else {
      out += "{"
      rest = after
      continue
    }
    let close = after.index(after: name.endIndex)
    if let value = args[String(name)] {
      out += value
    } else if name == "count", let count {
      out += stringOfNumber(count)
    } else {
      out += rest[open..<close]
    }
    rest = rest[close...]
  }
  return out + rest
}
