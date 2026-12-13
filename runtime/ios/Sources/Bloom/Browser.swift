// Bloom (I/O): Browser.bloom on iOS: the system's browser (`Browser.open`), the share sheet (`share(url:title:text:)`), and the
// page facts a native app does not have (`Browser.origin`, `Browser.fragment`: none off the web; `OpenerPage`: no opener). `EmbeddingPage` and
// `PopupWindow` (a page framed by another, a popup window) are the web's alone and are not here.
import Foundation

#if canImport(UIKit)
import UIKit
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

  /// The origin of the page the app runs in: `none` off the web.
  public static var origin: String? { nil }

  /// The fragment of the page's address: `none` off the web.
  public static var fragment: String? { nil }
}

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
