#if canImport(SwiftUI)
import SwiftUI
import Testing
@testable import BloomUI

@Suite @MainActor struct HeaderTests {
  @Test func aFloatingHeaderDefaultsToTheSystemScrollEdge() {
    let header = Header("Explore")
    #expect(header.presentationStyle == .floating)
    #expect(header.edge == .auto)
    let bar = header.presentation(.bar).bloomScrollEdge(.none)
    #expect(bar.presentationStyle == .bar && bar.edge == .none)
    #expect(header.presentationStyle == .floating && header.edge == .auto)
  }

  @Test func leadingAndTrailingGroupsRetainTheirControls() {
    let header = Header("Explore")
      .bloomToolbarLeading(BloomUI.Button("Back"))
      .bloomToolbar(BloomUI.Button("Search"), BloomUI.Icon(.search))
    #expect(header.leading.count == 1)
    #expect(header.trailing.count == 2)
  }
}
#endif

#if canImport(AppKit) && canImport(SwiftUI)
import AppKit

@MainActor private final class FooterState: ObservableObject {
  @Published var height: CGFloat = 44
}

private struct FooterProbe: NSViewRepresentable {
  func makeNSView(context: Context) -> NSButton { NSButton(title: "Footer action", target: nil, action: nil) }
  func updateNSView(_ nsView: NSButton, context: Context) {}
  func sizeThatFits(_ proposal: ProposedViewSize, nsView: NSButton, context: Context) -> CGSize? {
    proposal.replacingUnspecifiedDimensions()
  }
}

private struct ScrollingWithFooter: View {
  @ObservedObject var state: FooterState
  var body: some View {
    SwiftUI.ScrollView {
      SwiftUI.Text("Transcript").frame(maxWidth: .infinity).frame(height: 1500)
    }
    .bloomHeader(BloomUI.Header("Conversation").bloomScrollEdge(.none))
    .bloomScreenFooter(placement: .overlay, keyboard: .follow, scrollEdge: .none) {
      FooterProbe().frame(maxWidth: .infinity).frame(height: state.height)
    }
  }
}

@Test @MainActor func resizingTheOverlayFooterPreservesTheScrollAndItsFooterControl() throws {
  _ = NSApplication.shared
  let state = FooterState()
  let host = NSHostingView(rootView: ScrollingWithFooter(state: state))
  let window = NSWindow(contentRect: CGRect(x: 0, y: 0, width: 390, height: 700),
    styleMask: [.borderless], backing: .buffered, defer: false)
  window.isReleasedWhenClosed = false
  window.contentView = host
  window.orderBack(nil)
  defer { window.close() }

  func settle() {
    RunLoop.main.run(until: Date().addingTimeInterval(0.09))
    host.layoutSubtreeIfNeeded()
  }
  func find<T: NSView>(_ type: T.Type, in view: NSView) -> T? {
    if let item = view as? T { return item }
    for child in view.subviews {
      if let found = find(type, in: child) { return found }
    }
    return nil
  }

  settle()
  let scroll = try #require(find(NSScrollView.self, in: host))
  let button = try #require(find(NSButton.self, in: host))
  #expect(button.bounds.height == 44)
  state.height = 82
  settle()
  #expect(find(NSButton.self, in: host) === button)
  #expect(find(NSScrollView.self, in: host) === scroll)
  #expect(button.bounds.height == 82)
  let rect = button.convert(button.bounds, to: host)
  #expect(host.bounds.contains(rect))
  #expect(min(abs(rect.minY - host.bounds.minY), abs(rect.maxY - host.bounds.maxY)) < 1)
}
#endif

#if canImport(SwiftUI)
@Test @MainActor func theHeaderKeepsTheSearchBindingAndItsOtherToolbarControls() throws {
  var draft = "initial"
  let query = Binding(get: { draft }, set: { draft = $0 })
  let original = Header("Agents").bloomToolbarLeading(BloomUI.Button("Menu"))
  let header = original.search(Search(query).collapsible().placeholder("Find agents"))
  let search = try #require(header.searchField)
  #expect(original.searchField == nil && header.leading.count == 1)
  #expect(search.canCollapse && search.prompt == "Find agents")
  search.query.wrappedValue = "Mira"
  #expect(draft == "Mira")
}
#endif

#if canImport(AppKit) && canImport(SwiftUI)
@Test @MainActor func collapsedSearchEditsClearsAndRestoresTheBoundQueryOnReopen() throws {
  _ = NSApplication.shared
  let query = SearchDraft()
  let host = NSHostingView(rootView: HostedSearch(draft: query))
  let window = NSWindow(contentRect: CGRect(x: 0, y: 0, width: 360, height: 80),
    styleMask: [.titled], backing: .buffered, defer: false)
  window.isReleasedWhenClosed = false
  window.contentView = host
  window.orderBack(nil)
  defer { window.close() }

  func settle() {
    RunLoop.main.run(until: Date().addingTimeInterval(0.12))
    host.layoutSubtreeIfNeeded()
  }
  func editor(in view: NSView) -> NSTextField? {
    if let field = view as? NSTextField, field.isEditable { return field }
    for child in view.subviews { if let found = editor(in: child) { return found } }
    return nil
  }
  func click(_ x: CGFloat) throws {
    let point = host.convert(CGPoint(x: x, y: host.bounds.midY), to: nil)
    for kind: NSEvent.EventType in [.leftMouseDown, .leftMouseUp] {
      let event = try #require(NSEvent.mouseEvent(with: kind, location: point, modifierFlags: [],
        timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
        context: nil, eventNumber: 1, clickCount: 1, pressure: 1))
      window.sendEvent(event)
    }
    settle()
  }

  settle()
  #expect(editor(in: host) == nil)
  try click(host.bounds.midX)
  let input = try #require(editor(in: host))
  #expect(input.stringValue == "Mira")
  try click(host.bounds.maxX - 54)
  #expect(query.text == "")
  input.stringValue = "Pepe"
  NotificationCenter.default.post(name: NSControl.textDidChangeNotification, object: input)
  settle()
  #expect(query.text == "Pepe")
  try click(host.bounds.maxX - 15)
  #expect(editor(in: host) == nil && query.text == "Pepe")
  try click(host.bounds.midX)
  #expect(editor(in: host)?.stringValue == "Pepe")
}

@MainActor private final class SearchDraft: ObservableObject {
  @Published var text = "Mira"
}
private struct HostedSearch: View {
  @ObservedObject var draft: SearchDraft
  var body: some View {
    Search($draft.text).collapsible().placeholder("Find agents")
  }
}
#endif
