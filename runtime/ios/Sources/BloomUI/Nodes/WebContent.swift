// `stdlib/Bloom/WebContent.bloom` on SwiftUI: a third party's page inside the app in a `WKWebView`, and the JSON messages it and the
// app send each other, as Android's `WebView` (`WebContentExterns.kt`) has them. JavaScript runs (a provider's page needs it); no
// native object is reachable from the page beyond the one message handler, which reads only while the app listens (`onMessage`);
// a page that sends the view to an origin it was not given opens that address in the browser instead. After each load the app
// posts the page the text `{"bloom":"connect"}` with a `MessagePort` (`event.ports[0]`), as Android does, and a page posts
// `JSON.stringify(m)` through it; what it posts reaches `onMessage` only from an allowed origin (the URL's own by default,
// `allowedOrigins` otherwise). The app's messages reach the page as their JSON text, at the page's own origin only, once it has
// loaded.
#if canImport(SwiftUI) && canImport(WebKit)
import SwiftUI
import WebKit
import Bloom

/// A browser feature a page inside the app may use, beyond running its scripts and forms.
public enum WebContentPermission: String, Sendable, CaseIterable {
  /// The Payment Request API: a wallet's pay sheet from inside the page.
  case payment = "payment"
  /// A passkey or security key (WebAuthn's `get`).
  case publicKeyCredentials = "publickey-credentials-get"
  /// Writing to the clipboard.
  case clipboardWrite = "clipboard-write"
  /// Going full screen.
  case fullscreen = "fullscreen"
  /// Starting to play by itself.
  case autoplay = "autoplay"
  /// Playing protected media.
  case encryptedMedia = "encrypted-media"
  /// Picture in picture, from the page's own player.
  case pictureInPicture = "picture-in-picture"
  /// Sending the app's page to another address after a press in the page (the web's; a native view has no page of the app).
  case topNavigation = "top-navigation"
}

/// One message a page inside the app posted.
public struct WebContentMessage: Sendable {
  /// The origin of the page that posted it, already one the view allows.
  public let origin: String
  /// The message, read as JSON (a string holding a JSON object or array is that JSON; text JSON cannot read is `JSONValue.null`).
  public let data: JSONValue

  public init(origin: String, data: JSONValue) {
    self.origin = origin
    self.data = data
  }
}

/// The app's end of the line to a `WebContent`: what it posts the page, and whether the page has loaded. Hold it in a `@State`; give
/// it to one `WebContent`.
@MainActor
@Observable
public final class WebContentChannel {
  /// Whether the page has loaded (each new page of the view loads again).
  public var loaded: Bool = false
  /// The view the channel reaches, while a `WebContent` holds it.
  @ObservationIgnored weak var view: WKWebView?
  /// What waits for the page to load.
  @ObservationIgnored var pending: [String] = []

  public init() {}

  /// Posts `message` to the page at its own origin: now when it has loaded, else once it does. False when no `WebContent` holds
  /// this channel.
  @discardableResult
  public func post(message: JSONValue) -> Bool {
    guard view != nil else { return false }
    let text = JSON.stringify(message)
    if loaded { deliver(text) } else { pending.append(text) }
    return true
  }

  /// The page loaded: what waited is posted.
  func didLoad() {
    loaded = true
    let waiting = pending
    pending = []
    for text in waiting { deliver(text) }
  }

  private func deliver(_ text: String) {
    view?.evaluateJavaScript("window.postMessage(\(webContentLiteral(text)), location.origin)", completionHandler: nil)
  }
}

/// A third party's page, drawn in the app's layout: it fills the width it is given and is as tall as its frame (`.frame(height:)`).
public struct WebContent: View {
  /// The page: `https:` (`http:` for `localhost` only, in development).
  public let url: BloomURL
  /// The line to post the page through; none when the app only shows it.
  public var channel: WebContentChannel?
  /// The origins whose messages are read and that the view may show: the URL's own when empty.
  public var allowedOrigins: [String]
  /// The browser features the page may use.
  public var permissions: [WebContentPermission]
  /// What the page is, for VoiceOver.
  public var title: String
  /// Each message the page posts, from an allowed origin. With none, the page's messages are not read at all.
  public var onMessage: ((WebContentMessage) -> Void)?
  /// Each time a page of the view has loaded.
  public var onLoad: (() -> Void)?
  /// The page is one the app serves itself (the web's; a native view has no app origin).
  public var appPage: Bool
  /// The address the page is asked from (its `Referer`): a provider that names who embeds it is given the app's site.
  public var referrer: String

  @State private var ownChannel = WebContentChannel()

  public init(
    url: BloomURL, channel: WebContentChannel? = nil, allowedOrigins: [String] = [], permissions: [WebContentPermission] = [],
    title: String = "", onMessage: ((WebContentMessage) -> Void)? = nil, onLoad: (() -> Void)? = nil, appPage: Bool = false,
    referrer: String = ""
  ) {
    self.url = url
    self.channel = channel
    self.allowedOrigins = allowedOrigins
    self.permissions = permissions
    self.title = title
    self.onMessage = onMessage
    self.onLoad = onLoad
    self.appPage = appPage
    self.referrer = referrer
  }

  public var body: some View {
    let line = channel ?? ownChannel
    WebContentSurface(
      page: WebContentPage(
        url: url.absoluteString,
        origins: allowedOrigins.isEmpty ? [webContentOrigin(url.absoluteString)].compactMap { $0 } : allowedOrigins,
        permissions: Set(permissions),
        referrer: referrer,
        listens: onMessage != nil
      ),
      channel: line,
      onMessage: { origin, text in onMessage?(WebContentMessage(origin: origin, data: webContentData(text))) },
      onLoad: {
        line.didLoad()
        onLoad?()
      }
    )
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .accessibilityLabel(title)
  }
}

/// What a `WebContent` shows, and how: the page, the origins it may show and hear from, what it may use and whether it is heard.
struct WebContentPage: Equatable {
  let url: String
  let origins: [String]
  let permissions: Set<WebContentPermission>
  let referrer: String
  let listens: Bool
}

/// The name of the one message handler a page reaches.
private let webContentHandler = "bloomWebContent"

/// Hands the page a port after each load (`{"bloom":"connect"}`, Android's text), whose messages reach the handler as text.
private let webContentConnect = """
  (function () {
    var line = new MessageChannel();
    line.port1.onmessage = function (e) {
      var text = typeof e.data === "string" ? e.data : JSON.stringify(e.data);
      window.webkit.messageHandlers.\(webContentHandler).postMessage(text);
    };
    window.postMessage('{"bloom":"connect"}', location.origin, [line.port2]);
  })();
  """

/// The view's native side: the `WKWebView`, its navigation and its messages.
@MainActor
final class WebContentCoordinator: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
  var page: WebContentPage
  var onMessage: (String, String) -> Void
  var onLoad: () -> Void

  init(page: WebContentPage, onMessage: @escaping (String, String) -> Void, onLoad: @escaping () -> Void) {
    self.page = page
    self.onMessage = onMessage
    self.onLoad = onLoad
  }

  func makeView(channel: WebContentChannel) -> WKWebView {
    let configuration = WKWebViewConfiguration()
    configuration.websiteDataStore = .nonPersistent()
    #if os(iOS)
    configuration.allowsInlineMediaPlayback = true
    configuration.allowsPictureInPictureMediaPlayback = page.permissions.contains(.pictureInPicture)
    configuration.mediaTypesRequiringUserActionForPlayback = page.permissions.contains(.autoplay) ? [] : .all
    #endif
    // The handler holds the coordinator weakly: the content controller keeps its handlers.
    configuration.userContentController.add(WeakScriptHandler(self), name: webContentHandler)
    let view = WKWebView(frame: .zero, configuration: configuration)
    view.navigationDelegate = self
    channel.view = view
    load(view)
    return view
  }

  func load(_ view: WKWebView) {
    guard webContentOrigin(page.url) != nil, let target = URL(string: page.url) else { return }
    var request = URLRequest(url: target)
    if !page.referrer.isEmpty { request.setValue(page.referrer, forHTTPHeaderField: "Referer") }
    view.load(request)
  }

  func webView(
    _ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
    decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void
  ) {
    guard let target = navigationAction.request.url else { return decisionHandler(.cancel) }
    let main = navigationAction.targetFrame?.isMainFrame ?? true
    if !main || target.scheme == "about" || webContentOrigin(target.absoluteString).map(page.origins.contains) == true {
      return decisionHandler(.allow)
    }
    // An origin it was not given: the browser shows it (a web address only), the view stays where it is.
    if target.scheme == "https" || target.scheme == "http" { openOutside(target) }
    decisionHandler(.cancel)
  }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    if page.listens { webView.evaluateJavaScript(webContentConnect, completionHandler: nil) }
    onLoad()
  }

  func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
    guard page.listens, let text = message.body as? String else { return }
    let origin = message.frameInfo.securityOrigin
    let port = origin.port == 0 || (origin.protocol == "https" && origin.port == 443) || (origin.protocol == "http" && origin.port == 80)
      ? "" : ":\(origin.port)"
    let from = "\(origin.protocol)://\(origin.host)\(port)"
    guard page.origins.contains(from) else { return }
    onMessage(from, text)
  }

  private func openOutside(_ target: URL) {
    #if os(iOS)
    UIApplication.shared.open(target)
    #elseif os(macOS)
    NSWorkspace.shared.open(target)
    #endif
  }
}

/// A script handler that does not keep its coordinator alive.
@MainActor
private final class WeakScriptHandler: NSObject, WKScriptMessageHandler {
  weak var target: WebContentCoordinator?

  init(_ target: WebContentCoordinator) { self.target = target }

  func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
    target?.userContentController(controller, didReceive: message)
  }
}

#if os(iOS)
private struct WebContentSurface: UIViewRepresentable {
  let page: WebContentPage
  let channel: WebContentChannel
  let onMessage: (String, String) -> Void
  let onLoad: () -> Void

  func makeCoordinator() -> WebContentCoordinator {
    WebContentCoordinator(page: page, onMessage: onMessage, onLoad: onLoad)
  }

  func makeUIView(context: Context) -> WKWebView { context.coordinator.makeView(channel: channel) }

  func updateUIView(_ view: WKWebView, context: Context) { update(view, context.coordinator) }
}
#elseif os(macOS)
private struct WebContentSurface: NSViewRepresentable {
  let page: WebContentPage
  let channel: WebContentChannel
  let onMessage: (String, String) -> Void
  let onLoad: () -> Void

  func makeCoordinator() -> WebContentCoordinator {
    WebContentCoordinator(page: page, onMessage: onMessage, onLoad: onLoad)
  }

  func makeNSView(context: Context) -> WKWebView { context.coordinator.makeView(channel: channel) }

  func updateNSView(_ view: WKWebView, context: Context) { update(view, context.coordinator) }
}
#endif

extension WebContentSurface {
  /// The view's latest handlers, and the page again when its address changed.
  func update(_ view: WKWebView, _ coordinator: WebContentCoordinator) {
    coordinator.onMessage = onMessage
    coordinator.onLoad = onLoad
    channel.view = view
    let moved = coordinator.page.url != page.url || coordinator.page.referrer != page.referrer
    coordinator.page = page
    if moved { coordinator.load(view) }
  }
}

/// `https:` anywhere, `http:` for this machine only (development): the page's origin, or none for any other address.
func webContentOrigin(_ url: String) -> String? {
  guard let parts = URLComponents(string: url), let scheme = parts.scheme?.lowercased(), let host = parts.host?.lowercased() else {
    return nil
  }
  let local = ["localhost", "127.0.0.1", "::1", "[::1]"].contains(host)
  guard scheme == "https" || (scheme == "http" && local) else { return nil }
  let port = parts.port.map { (scheme == "https" && $0 == 443) || (scheme == "http" && $0 == 80) ? "" : ":\($0)" } ?? ""
  return "\(scheme)://\(host)\(port)"
}

/// A message's JSON: a string that holds a JSON object or array is read as that JSON; text JSON cannot read is `JSONValue.null`.
func webContentData(_ text: String) -> JSONValue {
  let data = (try? JSON.parseStrict(text)) ?? .null
  if let inner = data.string, inner.hasPrefix("{") || inner.hasPrefix("[") { return (try? JSON.parseStrict(inner)) ?? data }
  return data
}

/// `text` as a JavaScript string literal.
private func webContentLiteral(_ text: String) -> String { JSON.stringify(.string(text)) }
#endif
