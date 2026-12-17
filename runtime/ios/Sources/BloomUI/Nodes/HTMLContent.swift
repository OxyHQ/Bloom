// `stdlib/Bloom/HTML.bloom`'s `HTMLContent` on SwiftUI: a sanitised document (written back by `serializeHTML`, every text and attribute
// escaped) in a `WKWebView`, as Android's `WebView` draws it (`HTMLExterns.kt`). The page's JavaScript is off and its storage is not the
// app's (a non-persistent store); a content rule list blocks every load but the pictures `sanitizeHTML` routed (the hosts
// `htmlLoadedHosts` names), and the list is in place before the document loads (no list, no document). A press on a link never
// navigates the view: an http(s), mailto or tel address opens outside it (the browser, the mail app, the phone), and a `#` link jumps
// inside the document. The document is drawn in the theme's ink and accent on a clear background, as tall as its content (the
// reader's scroll is the only one up and down; a wider table scrolls across inside it) and as wide as its column.
import Foundation
import Bloom
#if canImport(SwiftUI) && canImport(WebKit) && os(iOS)
import SwiftUI
import WebKit
#endif

/// The schemes a press may open outside the view.
let htmlContentOpenable: Set<String> = ["http", "https", "mailto", "tel"]

/// The document the view loads: the sanitised body under the frame the web draws it in (`html-content.ts`'s `BASE_CSS`), its colours
/// the theme's (CSS colours).
func htmlContentDocument(_ body: String, ink: String, accent: String, quiet: String, rule: String) -> String {
  "<!doctype html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">"
    + "<style>html,body{margin:0;padding:0;background:transparent;color:\(ink);overflow-wrap:break-word;"
    + "font-family:-apple-system,sans-serif;font-size:15px;line-height:1.5}"
    + "img{max-width:100%;height:auto}a{color:\(accent)}pre,code{white-space:pre-wrap;overflow-wrap:break-word}table{max-width:100%}"
    + "blockquote{margin:0 0 0 8px;padding-left:12px;border-left:3px solid \(rule);color:\(quiet)}</style></head><body>"
    + body + "</body></html>"
}

/// The content rule list (WebKit's content blocker JSON) a document's view loads under: every load of a network or a local scheme is
/// blocked, then an `https` load from one of `hosts` (the routed pictures') is let through. The document itself is the view's own
/// string, never a load.
func htmlContentRules(_ hosts: [String]) -> String {
  var rules: [JSONValue] = [
    .object([
      "trigger": .object(["url-filter": "^(https?|wss?|ftp|file|data|blob):"]),
      "action": .object(["type": "block"]),
    ])
  ]
  for host in Set(hosts.map { $0.lowercased() }).sorted() where htmlContentHost(host) {
    let escaped = host.replacingOccurrences(of: ".", with: "\\.")
    rules.append(
      .object([
        "trigger": .object(["url-filter": .string("^https://\(escaped)[:/]")]),
        "action": .object(["type": "ignore-previous-rules"]),
      ]))
  }
  return JSON.stringify(.array(rules))
}

/// Whether `host` is a plain host name (letters, digits, `-` and `.`), which a rule may name as it is.
func htmlContentHost(_ host: String) -> Bool {
  !host.isEmpty && host.unicodeScalars.allSatisfy { ("a"..."z").contains($0) || ("0"..."9").contains($0) || $0 == "-" || $0 == "." }
}

/// A short, stable name of a rule list (FNV-1a of its JSON), so one list is compiled per set of hosts.
func htmlContentRuleName(_ rules: String) -> String {
  var hash: UInt64 = 0xcbf2_9ce4_8422_2325
  for byte in rules.utf8 {
    hash ^= UInt64(byte)
    hash = hash &* 0x100_0000_01b3
  }
  return String(hash, radix: 16)
}

#if canImport(SwiftUI) && canImport(WebKit) && os(iOS)
/// A document from a stranger, drawn safely in the theme (a mail's body). It takes only a `SafeHTML`, so what it draws has been through
/// `sanitizeHTML`.
public struct HTMLContent: View {
  public let content: SafeHTML
  /// What it is, for a screen reader ("Email content").
  public var label: String

  @Environment(\.bloomPalette) private var palette
  @State private var height: CGFloat = 1

  public init(content: SafeHTML, label: String = "") {
    self.content = content
    self.label = label
  }

  public var body: some View {
    let css = { (color: BloomColor) -> String in
      let c = palette.resolved(color)
      let channel = { (v: Double) in Int((min(max(v, 0), 1) * 255).rounded()) }
      return "rgba(\(channel(c.red)),\(channel(c.green)),\(channel(c.blue)),\(min(max(c.alpha, 0), 1)))"
    }
    let document = htmlContentDocument(
      serializeHTML(content.nodes), ink: css(.foreground), accent: css(.primaryText), quiet: css(.muted), rule: css(.border))
    HTMLContentSurface(document: document, hosts: htmlLoadedHosts(content.nodes), height: $height)
      .frame(maxWidth: .infinity)
      .frame(height: height)
      .accessibilityLabel(label)
  }
}

/// The view's native side: the `WKWebView`, its rule list, its links and its height.
@MainActor
final class HTMLContentCoordinator: NSObject, WKNavigationDelegate {
  var height: Binding<CGFloat>
  private var document = ""
  private var hosts: [String] = []
  private var sizing: NSKeyValueObservation?

  init(height: Binding<CGFloat>) { self.height = height }

  func makeView() -> WKWebView {
    let configuration = WKWebViewConfiguration()
    configuration.websiteDataStore = .nonPersistent()
    configuration.defaultWebpagePreferences.allowsContentJavaScript = false
    configuration.preferences.javaScriptCanOpenWindowsAutomatically = false
    configuration.mediaTypesRequiringUserActionForPlayback = .all
    let view = WKWebView(frame: .zero, configuration: configuration)
    view.navigationDelegate = self
    view.isOpaque = false
    view.backgroundColor = .clear
    view.scrollView.backgroundColor = .clear
    view.scrollView.alwaysBounceVertical = false
    view.scrollView.bounces = false
    view.scrollView.showsVerticalScrollIndicator = false
    // As tall as what it drew: the reader's own scroll is the only one up and down.
    sizing = view.scrollView.observe(\.contentSize, options: [.new]) { [weak self] _, change in
      let drawn = max(1, change.newValue?.height ?? 1)
      // KVO calls on any thread: the height is the main actor's.
      Task { @MainActor [weak self] in
        guard let self, abs(self.height.wrappedValue - drawn) > 0.5 else { return }
        self.height.wrappedValue = drawn
      }
    }
    return view
  }

  /// Loads `document` under the rule list of `hosts`, once the list is in place; again only when either changed.
  func show(_ document: String, hosts: [String], in view: WKWebView) {
    guard document != self.document || hosts != self.hosts else { return }
    self.document = document
    self.hosts = hosts
    let rules = htmlContentRules(hosts)
    let identifier = "bloom.html-content.\(htmlContentRuleName(rules))"
    Task { @MainActor [weak self, weak view] in
      // No list, no document: nothing loads unblocked.
      guard let store = WKContentRuleListStore.default(),
        let list = try? await store.compileContentRuleList(forIdentifier: identifier, encodedContentRuleList: rules),
        let self, let view, self.document == document, self.hosts == hosts
      else { return }
      view.configuration.userContentController.removeAllContentRuleLists()
      view.configuration.userContentController.add(list)
      view.loadHTMLString(document, baseURL: nil)
    }
  }

  func webView(
    _ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
    decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void
  ) {
    guard let target = navigationAction.request.url else { return decisionHandler(.cancel) }
    let scheme = target.scheme?.lowercased() ?? ""
    // The document itself, and a `#` jump inside it.
    if scheme == "about" { return decisionHandler(.allow) }
    // The view never leaves its document: a pressed link opens outside it.
    if navigationAction.navigationType == .linkActivated && htmlContentOpenable.contains(scheme) {
      UIApplication.shared.open(target)
    }
    decisionHandler(.cancel)
  }
}

private struct HTMLContentSurface: UIViewRepresentable {
  let document: String
  let hosts: [String]
  let height: Binding<CGFloat>

  func makeCoordinator() -> HTMLContentCoordinator { HTMLContentCoordinator(height: height) }

  func makeUIView(context: Context) -> WKWebView { context.coordinator.makeView() }

  func updateUIView(_ view: WKWebView, context: Context) {
    context.coordinator.height = height
    context.coordinator.show(document, hosts: hosts, in: view)
  }

  static func dismantleUIView(_ view: WKWebView, coordinator: HTMLContentCoordinator) {
    view.stopLoading()
    view.navigationDelegate = nil
  }
}
#endif
