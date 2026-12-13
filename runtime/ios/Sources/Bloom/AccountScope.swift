// Bloom (data): `AccountScope`, the account an app shows now, and what belongs to it: `AccountScoped`, a store kept for each
// account; `PerAccount` (BloomUI's AccountViews.swift), a view drawn for one account; `HTTPClient.scoped()`, requests that belong to
// one account. The standard library's AccountScope.bloom, which the web and Android compile, written in Swift for the runtime: the
// same names, the same rules (its tests are AccountScopeTests.swift, the package's account-scope tests in Swift).
//
// An app whose person switches between accounts shows ONE account at a time. The app's account says who is in front, once
// (OxyCore's `OxyAccount` does it as it is made): `AccountScope.shared.follow { … }`. A store of the viewer's own state is one per
// account (`AccountScoped { account in Likes(account: account) }`), a screen is drawn for the account in front (`PerAccount`), and a
// client made for an account sends nothing once it has left (`client.scoped()`): a request it would send throws `AccountLeft`, a
// cancellation (`isCancelled`).
import Foundation
import Observation

/// Who is in front, as the app's account says it (`follow`): an account's id, `""` when nobody is signed in. Observable, so a view
/// that reads `key` (or a store of it) is drawn again when what the source reads changes (the app's session).
@MainActor
@Observable
public final class AccountScope {
  /// The app's one scope.
  public static let shared = AccountScope()

  /// What the app's account says: the account in front, `""` for nobody, `nil` while it does not know yet (its cold boot).
  @ObservationIgnored var source: () -> String? = { "" }
  /// The account last in front, kept across launches: what a cold boot is drawn for until the app's account knows, which in
  /// nearly every launch is the same account, so the first screens are not made twice.
  @ObservationIgnored let memory = KeyValueStore(name: "bloom.account-scope")
  @ObservationIgnored var remembered: String? = nil
  /// Each `AccountScoped`'s accounts and how it forgets one.
  @ObservationIgnored var holders: [AccountHolder] = []

  public init() {}

  /// The app's account says who is in front from now on: `source` answers the account's id, `""` when nobody is signed in, and
  /// `nil` while the account is not known yet. It is read anew each time, so a session that changes is in front at once.
  public func follow(_ source: @escaping () -> String?) {
    self.source = source
  }

  /// The account in front: its id, or `""` for nobody signed in. While the app's account does not know yet it is the account last in
  /// front (kept on the device), so a returning person's first screens are drawn once.
  public var key: String {
    if let now = source() {
      if now != lastKey() {
        remembered = now
        memory.set(now, for: "key")
      }
      return now
    }
    return lastKey()
  }

  func lastKey() -> String {
    if let known = remembered { return known }
    let stored = memory.string("key") ?? ""
    remembered = stored
    return stored
  }

  /// An account left the device (signed out of it): everything kept for it goes, its stores and what they persisted.
  public func forget(_ account: String) {
    for each in holders { each.forget(account) }
  }

  /// Every account left the device: everything kept for any of them goes.
  public func forgetAll() {
    for each in holders {
      for account in each.accounts() { each.forget(account) }
    }
  }

  /// Only `accounts` are on the device now (what a sign-out of one person or one context left): everything kept for any other goes.
  public func keep(only accounts: [String]) {
    for each in holders {
      for account in each.accounts() where !accounts.contains(account) { each.forget(account) }
    }
  }

  func register(_ holder: AccountHolder) {
    holders.append(holder)
  }
}

/// What the scope asks of each `AccountScoped`: the accounts it holds, and to forget one.
@MainActor
public struct AccountHolder {
  public let accounts: () -> [String]
  public let forget: (String) -> Void
}

/// How long an account's copy of a store is kept once another account is in front.
public enum AccountRetention: Sendable, Equatable {
  /// Kept, never drawn, while the account stays on the device (until `AccountScope.forget`): switching back finds it as it was.
  case kept
  /// Made anew each time the account comes in front: what only lasts while the account is shown.
  case whileInFront
}

/// A store of the viewer's own state, one copy per account (`current` is the account in front's), made by `make` the first time an
/// account reads it. `limit` accounts are kept at most, the one longest out of front going first.
@MainActor
public final class AccountScoped<T> {
  let make: (String) -> T
  let retention: AccountRetention
  let limit: Int
  /// What `make` must do when an account leaves the device besides dropping its copy (a store persisted per account clears it).
  let onForget: ((String) -> Void)?
  var copies: [String: T] = [:]
  /// The accounts held, the one most recently in front last.
  var order: [String] = []

  public init(
    _ retention: AccountRetention = .kept, limit: Int = 4, onForget: ((String) -> Void)? = nil, _ make: @escaping (String) -> T
  ) {
    self.make = make
    self.retention = retention
    self.limit = limit
    self.onForget = onForget
    AccountScope.shared.register(
      AccountHolder(accounts: { self.order }, forget: { account in self.forget(account) }))
  }

  /// The copy of the account in front (`AccountScope.shared.key`): a view that reads it is drawn again when another comes in front.
  public var current: T { of(AccountScope.shared.key) }

  /// The copy of `account`, made when it has none.
  public func of(_ account: String) -> T {
    if let held = copies[account] {
      if order.last != account { touch(account) }
      return held
    }
    let made = make(account)
    copies[account] = made
    touch(account)
    return made
  }

  /// The accounts that have a copy now.
  public var accounts: [String] { order }

  func touch(_ account: String) {
    var next = order.filter { $0 != account }
    next.append(account)
    if retention == .whileInFront {
      for other in next where other != account { copies.removeValue(forKey: other) }
      next = [account]
    }
    while next.count > limit {
      copies.removeValue(forKey: next.removeFirst())
    }
    order = next
  }

  /// `account`'s copy goes, and what it persisted.
  func forget(_ account: String) {
    copies.removeValue(forKey: account)
    order = order.filter { $0 != account }
    onForget?(account)
  }
}

/// A key-value store of one account (`<name>@<account>`), for a store whose copies are per account (`AccountScoped`). What `name`
/// held before it was per account (written by whoever was signed in then, nearly always the account now in front) is moved to the
/// first account that opens it, so nothing a person kept is lost when an app scopes it.
public func accountStore(_ name: String, _ account: String) -> KeyValueStore {
  let own = KeyValueStore(name: "\(name)@\(account)")
  let before = KeyValueStore(name: name)
  let held = before.keys
  if !held.isEmpty && own.keys.isEmpty {
    for key in held {
      if let value = before.string(key) { own.set(value, for: key) }
    }
    before.clear()
  }
  return own
}

/// A request of a client that belongs to an account (`HTTPClient.scoped()`) once another account is in front: it is not sent, and
/// throws `AccountLeft` (`AccountLeft.error(account)`), a cancellation (`isCancelled`), not a failure to report. `error as?
/// AccountLeft` reads it.
public struct AccountLeft: Error, Equatable, Sendable, CustomStringConvertible {
  /// The account the request belonged to.
  public let account: String

  public init(account: String) { self.account = account }

  public var description: String { "the account \(account) is no longer in front" }

  /// What work of `account` throws once it is no longer in front.
  public static func error(_ account: String) -> any Error { AccountLeft(account: account) }

  /// The `AccountLeft` an error is, or none.
  public static func cast(_ error: any Error) -> AccountLeft? { error as? AccountLeft }
}

/// The account a client's requests belong to (`HTTPClient.scoped()`), and how to read who is in front now. A class, so that two
/// clients are equal when they share the very same one, as `HTTPAuthorization` is.
public final class HTTPOwner: Sendable, Hashable {
  public let account: String
  let front: @MainActor @Sendable () -> String

  public init(account: String, front: @escaping @MainActor @Sendable () -> String) {
    self.account = account
    self.front = front
  }

  public static func == (a: HTTPOwner, b: HTTPOwner) -> Bool { a === b }
  public func hash(into hasher: inout Hasher) { hasher.combine(ObjectIdentifier(self)) }
}

extension HTTPClient {
  /// The client whose requests belong to `account` (by default the account in front now, `AccountScope.shared.key`): once another
  /// account is in front, each request it would send is not sent and throws `AccountLeft` (a cancellation).
  @MainActor
  public func scoped(to account: String? = nil) -> HTTPClient {
    HTTPClient(
      baseURL: baseURL, headers: headers, timeoutSeconds: timeoutSeconds, authorization: authorization,
      owner: HTTPOwner(account: account ?? AccountScope.shared.key, front: { AccountScope.shared.key }))
  }
}
