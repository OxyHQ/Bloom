// Bloom (I/O): Browser.bloom on iOS: the system's browser (`Browser.open`), a provider's sign-in (`Browser.openAuthSession`, in
// `ASWebAuthenticationSession`), the share sheet (`share(url:title:text:)`), and the
// page facts a native app does not have (`Browser.origin`, `Browser.fragment`: none off the web; `OpenerPage`: no opener). `EmbeddingPage` and
// `PopupWindow` (a page framed by another, a popup window) are the web's alone and are not here.
import Foundation

#if canImport(UIKit)
import UIKit
#endif

#if canImport(AuthenticationServices) && canImport(UIKit) && !os(watchOS) && !os(tvOS)
import AuthenticationServices
#endif

/// What became of a `share(url:title:text:)`.
public enum ShareOutcome: String, Sendable, Hashable, CaseIterable {
  /// The system's share sheet took it.
  case shared
  /// There was no share sheet: the text and the link went to the clipboard instead. Say so ("Link copied").
  case copied
  /// The person closed the share sheet without sharing.
  case dismissed
  /// Neither the sheet nor the clipboard could take it.
  case failed
}

/// Hands a link to the system's share sheet (`UIActivityViewController`: `text` before the link, `title` as the subject). Where
/// there is no sheet to show (no window), `text` and the link are copied instead and the answer is `.copied`.
public func share(url: String, title: String? = nil, text: String? = nil) async -> ShareOutcome {
  #if canImport(UIKit) && !os(watchOS)
  return await withCheckedContinuation { (done: CheckedContinuation<ShareOutcome, Never>) in
    bloomOnMain {
      var items: [Any] = []
      if let text, !text.isEmpty { items.append(text) }
      items.append(Foundation.URL(string: url) ?? url)
      guard let presenter = bloomPresenter() else {
        UIPasteboard.general.string = [text, url].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " ")
        done.resume(returning: .copied)
        return
      }
      let sheet = UIActivityViewController(activityItems: items, applicationActivities: nil)
      if let title, !title.isEmpty { sheet.setValue(title, forKey: "subject") }
      sheet.completionWithItemsHandler = { _, completed, _, error in
        done.resume(returning: error != nil ? .failed : (completed ? .shared : .dismissed))
      }
      // An iPad shows the sheet as a popover, anchored to the middle of the screen.
      if let popover = sheet.popoverPresentationController {
        popover.sourceView = presenter.view
        popover.sourceRect = CGRect(x: presenter.view.bounds.midX, y: presenter.view.bounds.midY, width: 0, height: 0)
        popover.permittedArrowDirections = []
      }
      presenter.present(sheet, animated: true)
    }
  }
  #else
  return .failed
  #endif
}

/// Where `Browser.open` shows an address.
public enum BrowserTarget: Sendable, Hashable {
  /// Outside the app (the system's browser): the app stays where it was.
  case newTab
  /// The web's own tab; on iOS the same as `.newTab`, as the app has no tab to leave.
  case sameTab
}

/// The system's browser.
public struct Browser: Sendable {
  /// Whether something on this device opens `url` (`UIApplication.canOpenURL`): `http` and `https` always; another scheme
  /// (`tel:`, `sms:`) only when `Info.plist`'s `LSApplicationQueriesSchemes` lists it (`queries: [.scheme("tel")]`), as iOS
  /// answers false for any other. An iPad with no phone answers false for `tel:`.
  public static func canOpen(_ url: BloomURL) -> Bool {
    guard let link = Foundation.URL(string: url.absoluteString), let scheme = link.scheme?.lowercased(), !scheme.isEmpty else {
      return false
    }
    if scheme == "http" || scheme == "https" { return true }
    #if canImport(UIKit) && os(iOS)
    let ask: @MainActor @Sendable () -> Bool = { UIApplication.shared.canOpenURL(link) }
    if Thread.isMainThread {
      return MainActor.assumeIsolated { ask() }
    }
    return DispatchQueue.main.sync { MainActor.assumeIsolated { ask() } }
    #else
    return false
    #endif
  }

  /// Shows `url` outside the app (the system's browser, or the app a universal link belongs to). False when nothing can open it.
  @discardableResult
  public static func open(_ url: BloomURL, target: BrowserTarget = .newTab) -> Bool {
    #if canImport(UIKit) && !os(watchOS)
    guard let link = Foundation.URL(string: url.absoluteString), let scheme = link.scheme?.lowercased(), !scheme.isEmpty else {
      return false
    }
    bloomOnMain { UIApplication.shared.open(link) }
    return true
    #else
    return false
    #endif
  }

  /// Signs the person in at a provider in `ASWebAuthenticationSession` and answers the address the provider sent them back to
  /// (`returnTo`'s: the app's scheme, or an `https` address of its associated domains), to the screen that asked: it is never
  /// opened as a link, so no screen is pushed. `nil` when the person cancels, or the session cannot start. Throws a
  /// cancellation when `cancellation` fires (or the task is cancelled) first; the sheet is then closed.
  public static func openAuthSession(
    _ url: BloomURL, returningTo returnTo: String, cancellation: TaskSignal? = nil
  ) async throws -> BloomURL? {
    try cancellation?.checkCancellation()
    #if canImport(AuthenticationServices) && canImport(UIKit) && !os(watchOS) && !os(tvOS)
    guard let page = Foundation.URL(string: url.absoluteString), let back = Foundation.URL(string: returnTo),
      let scheme = back.scheme?.lowercased(), !scheme.isEmpty
    else { return nil }
    let session = await BloomAuthSession()
    let off = cancellation?.onCancel { bloomOnMain { session.cancel() } }
    defer { off?() }
    let answer: Foundation.URL? = await withTaskCancellationHandler {
      await withCheckedContinuation { (done: CheckedContinuation<Foundation.URL?, Never>) in
        bloomOnMain { session.start(page, returningTo: back, scheme: scheme, done) }
      }
    } onCancel: {
      bloomOnMain { session.cancel() }
    }
    try cancellation?.checkCancellation()
    try Task.checkCancellation()
    return answer.flatMap { BloomURL(string: $0.absoluteString) }
    #else
    return nil
    #endif
  }

  /// The origin of the page the app runs in: `none` off the web.
  public static var origin: String? { nil }

  /// The fragment of the page's address: `none` off the web.
  public static var fragment: String? { nil }

  /// Native apps have no page address to edit when consuming a web-only link.
  public static func clearFragment() {}

  // These are facts about a document served by the web host. A native view has
  // no first web frame and its locale and current account are independent.
  public static var interfaceLanguage: String? { nil }
  public static var servedLanguage: String? { nil }
  public static var remembersSignedIn: Bool { false }
  public static func rememberSignedIn(_ signedIn: Bool) {}
  public static func removeServedFrame() {}
  public static func scrollPageToTop() -> Bool { false }
}

#if canImport(AuthenticationServices) && canImport(UIKit) && !os(watchOS) && !os(tvOS)
/// One `Browser.openAuthSession`: the system's sign-in sheet over the window in front, and its answer, given once.
@MainActor
private final class BloomAuthSession: NSObject, ASWebAuthenticationPresentationContextProviding {
  private var session: ASWebAuthenticationSession?
  private var done: CheckedContinuation<Foundation.URL?, Never>?
  private var cancelled = false
  /// The window the sheet is drawn over, read on the main actor as it starts (the system asks for it from its own).
  nonisolated(unsafe) private var anchor: ASPresentationAnchor!

  func start(
    _ page: Foundation.URL, returningTo back: Foundation.URL, scheme: String,
    _ done: CheckedContinuation<Foundation.URL?, Never>
  ) {
    if cancelled {
      done.resume(returning: nil)
      return
    }
    self.done = done
    anchor = bloomPresenter()?.view.window ?? ASPresentationAnchor()
    // The session holds this until it ends; `finish` lets it go. `@Sendable`: the system may call it off the main actor.
    let finished: @Sendable (Foundation.URL?, (any Error)?) -> Void = { url, _ in
      bloomOnMain { self.finish(url) }
    }
    let session: ASWebAuthenticationSession
    if #available(iOS 17.4, *), scheme == "https", let host = back.host {
      // An associated domain's address: the sheet ends there (a universal link the app answers).
      session = ASWebAuthenticationSession(url: page, callback: .https(host: host, path: back.path), completionHandler: finished)
    } else {
      session = ASWebAuthenticationSession(url: page, callbackURLScheme: scheme, completionHandler: finished)
    }
    session.presentationContextProvider = self
    self.session = session
    if !session.start() { finish(nil) }
  }

  func cancel() {
    cancelled = true
    session?.cancel()
    finish(nil)
  }

  private func finish(_ url: Foundation.URL?) {
    session = nil
    let waiting = done
    done = nil
    waiting?.resume(returning: url)
  }

  nonisolated func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor { anchor }
}
#endif

/// The page that opened this one as a popup: the web's alone. A native app is never one, so there is no opener to answer and no
/// window to close.
public struct OpenerPage: Sendable {
  /// Whether a page opened this one as a popup: never on iOS.
  public static var hasOpener: Bool { false }

  /// Posts `message` to the page that opened this one: false on iOS, which has none.
  @discardableResult
  public static func answer(_ message: JSONValue, to origin: String) -> Bool { false }

  /// Closes this page's window: nothing on iOS.
  public static func close() {}
}
