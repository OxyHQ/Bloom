#if canImport(AppKit) && canImport(SwiftUI)
import AppKit
import Foundation
import Observation
import SwiftUI
import Testing
@testable import Bloom
@testable import BloomUI

// The standard library's account-scope tests (compiler/crates/bloomc/tests/account-scope-package, which the web and Android run) on
// the Swift runtime: a viewer's stores as an app writes them, who is in front as an app's account says it, and `PerAccount`. One
// serialized suite: `AccountScope.shared` is the process's one scope, and the view test waits for frames, when another test would
// otherwise change who is in front under it.

/// Who the tests sign in: an account's id, "" for nobody, nil while the session is not known yet.
@MainActor private final class FakeSession {
  var account: String? = ""
}

@MainActor private let session = FakeSession()

@MainActor private func signIn(_ account: String?) {
  AccountScope.shared.follow { session.account }
  session.account = account
}

/// The posts one account liked.
@MainActor @Observable private final class Likes {
  let account: String
  private(set) var liked: [String] = []
  init(account: String) { self.account = account }
  func like(_ id: String) { liked.append(id) }
  static let scoped = AccountScoped { account in Likes(account: account) }
  static var shared: Likes { scoped.current }
}

/// A sheet that is open for the account in front only.
@MainActor @Observable private final class OpenSheet {
  var open = false
  static let scoped = AccountScoped(.whileInFront) { _ in OpenSheet() }
  static var shared: OpenSheet { scoped.current }
}

/// How many accounts a store with a limit of two keeps.
@MainActor private final class Recent {
  let account: String
  init(account: String) { self.account = account }
  static let scoped = AccountScoped(limit: 2) { account in Recent(account: account) }
  static var shared: Recent { scoped.current }
  static var held: [String] { scoped.accounts }
}

/// A store persisted per account (`accountStore`), cleared when its account leaves the device.
@MainActor private final class Drafts {
  let store: KeyValueStore
  init(account: String) { store = accountStore("scope.drafts", account) }
  static let scoped = AccountScoped(onForget: { account in accountStore("scope.drafts", account).clear() }) { account in
    Drafts(account: account)
  }
  static var shared: Drafts { scoped.current }
}

/// Who is in front for the test, as an app's session says it.
@MainActor @Observable private final class Front {
  var account: String? = "ana"
}

/// What the screen saw: each time it was made (its `@State` fresh), the account it was made for.
@MainActor private final class Made {
  var accounts: [String] = []
}

private struct ScopedScreen: View {
  let made: Made
  @State private var account = AccountScope.shared.key
  var body: some View {
    SwiftUI.Color.clear.frame(width: 10, height: 10).onAppear { made.accounts.append(account) }
  }
}

@MainActor @Suite(.serialized) struct AccountScopeTests {
  @Test func eachAccountHasItsOwnCopyKeptWhileAnotherIsInFront() {
    signIn("a")
    Likes.shared.like("p1")
    #expect(Likes.shared.account == "a")
    #expect(Likes.shared.liked == ["p1"])
    signIn("b")
    #expect(Likes.shared.account == "b")
    #expect(Likes.shared.liked.isEmpty)
    Likes.shared.like("p2")
    signIn("a")
    #expect(Likes.shared.liked == ["p1"])
    signIn("b")
    #expect(Likes.shared.liked == ["p2"])
    signIn("")
    #expect(Likes.shared.liked.isEmpty)
  }

  @Test func anAccountThatLeavesTheDeviceTakesItsCopyWithIt() {
    signIn("c")
    Likes.shared.like("p3")
    signIn("d")
    AccountScope.shared.forget("c")
    signIn("c")
    #expect(Likes.shared.liked.isEmpty)
    Likes.shared.like("p4")
    AccountScope.shared.forgetAll()
    #expect(Likes.shared.liked.isEmpty)
  }

  @Test func aStoreKeptOnlyWhileItsAccountIsInFrontIsMadeAnewWhenItComesBack() {
    signIn("a")
    OpenSheet.shared.open = true
    signIn("b")
    #expect(!OpenSheet.shared.open)
    signIn("a")
    #expect(!OpenSheet.shared.open)
  }

  @Test func aStoreKeepsItsLimitOfAccountsTheOneLongestOutOfFrontGoingFirst() {
    signIn("x")
    _ = Recent.shared
    signIn("y")
    _ = Recent.shared
    signIn("x")
    _ = Recent.shared
    signIn("z")
    _ = Recent.shared
    #expect(Recent.held == ["x", "z"])
  }

  @Test func aColdBootIsDrawnForTheAccountLastInFront() {
    signIn("e")
    #expect(AccountScope.shared.key == "e")
    signIn(nil)
    #expect(AccountScope.shared.key == "e")
    signIn("")
    #expect(AccountScope.shared.key == "")
    signIn(nil)
    #expect(AccountScope.shared.key == "")
  }

  @Test func aStorePersistedPerAccountStartsWithWhatTheUnscopedStoreHeldAndGoesWithItsAccount() {
    for name in ["scope.drafts", "scope.drafts@f", "scope.drafts@g"] { KeyValueStore(name: name).clear() }
    AccountScope.shared.forgetAll()
    KeyValueStore(name: "scope.drafts").set("hello", for: "draft")
    signIn("f")
    #expect(Drafts.shared.store.string("draft") == "hello")
    #expect(KeyValueStore(name: "scope.drafts").string("draft") == nil)
    signIn("g")
    #expect(Drafts.shared.store.string("draft") == nil)
    Drafts.shared.store.set("mine", for: "draft")
    AccountScope.shared.forget("f")
    #expect(KeyValueStore(name: "scope.drafts@f").string("draft") == nil)
    #expect(KeyValueStore(name: "scope.drafts@g").string("draft") == "mine")
    AccountScope.shared.forget("g")
  }

  @Test func aScopedClientSendsNothingOnceItsAccountLeftACancellation() async {
    signIn("h")
    let client = HTTPClient(baseURL: BloomURL.parse("http://127.0.0.1:9")!).scoped()
    #expect(client.account == "h")
    signIn("i")
    var refused: String?
    var cancelled = false
    do {
      _ = try await client.send(.get, "anything")
    } catch {
      refused = (error as? AccountLeft)?.account
      cancelled = isCancelled(error)
    }
    #expect(refused == "h")
    #expect(cancelled)
    #expect(AccountLeft.cast(AccountLeft.error("h")) == AccountLeft(account: "h"))
    // A client of the account in front goes on as any other, and a copy keeps its owner.
    #expect(client.timeout(.seconds(5)).account == "h")
    #expect(client.adding(header: "x", value: "y").owner == client.owner)
  }

  @Test func aSignOutThatLeavesSomeAccountsOnTheDeviceKeepsOnlyTheirs() {
    signIn("j")
    Likes.shared.like("p5")
    signIn("k")
    Likes.shared.like("p6")
    AccountScope.shared.keep(only: ["k"])
    #expect(Likes.shared.liked == ["p6"])
    signIn("j")
    #expect(Likes.shared.liked.isEmpty)
  }

  @Test func perAccountMakesItsContentAgainForAnotherAccountAndKeepsItForTheSame() async throws {
    _ = NSApplication.shared
    let front = Front()
    AccountScope.shared.follow { front.account }
    let made = Made()
    let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 100, height: 100), styleMask: [.borderless], backing: .buffered, defer: false)
    window.isReleasedWhenClosed = false
    let host = NSHostingView(rootView: PerAccount { ScopedScreen(made: made) })
    window.contentView = host
    window.orderBack(nil)
    defer {
      window.close()
      AccountScope.shared.follow { "" }
    }
    func until(_ condition: () -> Bool) async throws {
      for _ in 0..<150 {
        host.layoutSubtreeIfNeeded()
        if condition() { return }
        try await Task.sleep(for: .milliseconds(20))
      }
    }
    try await until { made.accounts == ["ana"] }
    #expect(made.accounts == ["ana"])
    // Another account in front: the screen is made again, as that account.
    front.account = "bo"
    try await until { made.accounts == ["ana", "bo"] }
    #expect(made.accounts == ["ana", "bo"])
    // The session not known yet (a cold boot): the account last in front, the same screen.
    front.account = nil
    for _ in 0..<5 {
      host.layoutSubtreeIfNeeded()
      try await Task.sleep(for: .milliseconds(20))
    }
    #expect(made.accounts == ["ana", "bo"])
  }
}
#endif
