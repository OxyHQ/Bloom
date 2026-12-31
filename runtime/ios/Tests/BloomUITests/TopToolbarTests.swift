#if canImport(SwiftUI)
import SwiftUI
import Testing
@testable import BloomUI

@Suite @MainActor struct TopToolbarTests {
  @Test func aWideVariantCanRevealThePanelHiddenOnCompactScreens() {
    let compact = SwiftUI.Text("Albums").bloomHidden()
    let wide = compact.bloomHidden(false)
    #expect(compact.hidden)
    #expect(!wide.hidden)
    #expect(wide.content == compact.content)
  }

  @Test func aFloatingTopToolbarDefaultsToTheSystemScrollEdge() {
    let topToolbar = TopToolbar("Explore")
    #expect(topToolbar.presentationStyle == .floating)
    #expect(topToolbar.edge == .auto)
    let bar = topToolbar.presentation(.bar).bloomScrollEdge(.none)
    #expect(bar.presentationStyle == .bar && bar.edge == .none)
    #expect(topToolbar.presentationStyle == .floating && topToolbar.edge == .auto)
  }

  @Test func panelActionsUseToolbarSizingWithoutRequestingSystemGlass() {
    var values = EnvironmentValues()
    #expect(!values.bloomUsesToolbarSize)
    values.bloomInPanelToolbar = true
    #expect(values.bloomUsesToolbarSize)
    #expect(!values.bloomInSystemToolbar)
    #expect(!values.bloomFloatingBottomToolbarInput)
    values.bloomInPanelToolbar = false
    values.bloomInSystemToolbar = true
    #expect(values.bloomUsesToolbarSize)
    values.bloomInSystemToolbar = false
    values.bloomFloatingBottomToolbarInput = true
    #expect(values.bloomUsesToolbarSize)
  }

  @Test func inPageBarsLeaveImplicitCompactNavigationToTheSystem() {
    let top = TopToolbar("Inbox")
    #expect(!top.usesPanelBar(inRow: true, regular: true))
    let pane = top.inPage()
    #expect(pane.usesPanelBar(inRow: true, regular: true))
    #expect(!pane.usesPanelBar(inRow: true, regular: false))
    #expect(!pane.usesPanelBar(inRow: false, regular: true))
    #expect(pane.bloomNavigationBarBackButtonHidden().usesPanelBar(inRow: true, regular: false))
    #expect(pane.bloomOnBack({}).usesPanelBar(inRow: true, regular: false))
    #expect(!pane.bloomTitleDisplay(.large).usesPanelBar(inRow: true, regular: true))
  }

  @Test func leadingAndTrailingGroupsRetainTheirControls() {
    let topToolbar = TopToolbar("Explore")
      .bloomToolbarLeading(BloomUI.Button("Back"))
      .bloomToolbar(BloomUI.Button("Search"), BloomUI.Icon(.search))
    #expect(topToolbar.leading.count == 1)
    #expect(topToolbar.trailing.count == 2)
  }
}
#endif

#if canImport(AppKit) && canImport(SwiftUI)
import AppKit

@MainActor private final class BottomToolbarState: ObservableObject {
  @Published var height: CGFloat = 44
  @Published var placement = BloomBottomToolbarPlacement.overlay
  @Published var keyboard = BloomBottomToolbarKeyboard.follow
  @Published var edge = Tokens.ScrollEdge.none
}

private struct BottomToolbarProbe: NSViewRepresentable {
  func makeNSView(context: Context) -> NSButton { NSButton(title: "BottomToolbar action", target: nil, action: nil) }
  func updateNSView(_ nsView: NSButton, context: Context) {}
  func sizeThatFits(_ proposal: ProposedViewSize, nsView: NSButton, context: Context) -> CGSize? {
    proposal.replacingUnspecifiedDimensions()
  }
}

@MainActor private func toolbarDescendant<T: NSView>(_ type: T.Type, in view: NSView) -> T? {
  if let item = view as? T { return item }
  for child in view.subviews {
    if let found = toolbarDescendant(type, in: child) { return found }
  }
  return nil
}

private struct ReadingAreaProbe: NSViewRepresentable {
  final class Pane: NSView {}
  func makeNSView(context: Context) -> Pane { Pane() }
  func updateNSView(_ view: Pane, context: Context) {}
  func sizeThatFits(_ proposal: ProposedViewSize, nsView: Pane) -> CGSize? {
    proposal.replacingUnspecifiedDimensions()
  }
}

@Test @MainActor func theInsetScreenProposesOnlyTheFreeHeightToTheReadingArea() throws {
  _ = NSApplication.shared
  let host = NSHostingView(rootView:
    ReadingAreaProbe().bloomScreenBottomToolbar(placement: .inset, keyboard: .follow, scrollEdge: .soft) {
      BottomToolbarProbe().frame(maxWidth: .infinity).frame(height: 126)
    }
  )
  let window = NSWindow(contentRect: CGRect(x: 0, y: 0, width: 390, height: 700),
    styleMask: [.borderless], backing: .buffered, defer: false)
  window.isReleasedWhenClosed = false
  window.contentView = host
  window.orderBack(nil)
  defer { window.close() }

  for height in [700.0, 445.0] {
    window.setContentSize(NSSize(width: 390, height: height))
    RunLoop.main.run(until: Date().addingTimeInterval(0.08))
    host.layoutSubtreeIfNeeded()
    let content = try #require(toolbarDescendant(ReadingAreaProbe.Pane.self, in: host))
    let bar = try #require(toolbarDescendant(NSButton.self, in: host))
    let frame = content.convert(content.bounds, to: host)
    let controls = bar.convert(bar.bounds, to: host)
    #expect(abs(controls.height - 126) < 1)
    #expect(abs(frame.height + controls.height - host.bounds.height) < 1)
    #expect(frame.intersection(controls).height < 1)
  }
}

private struct ScrollingWithBottomToolbar: View {
  @ObservedObject var state: BottomToolbarState
  var body: some View {
    SwiftUI.ScrollView {
      SwiftUI.Text("Transcript").frame(maxWidth: .infinity).frame(height: 1500)
    }
    .bloomTopToolbar(BloomUI.TopToolbar("Conversation").bloomScrollEdge(.none))
    .bloomScreenBottomToolbar(placement: state.placement, keyboard: state.keyboard, scrollEdge: state.edge) {
      BottomToolbarProbe().frame(maxWidth: .infinity).frame(height: state.height)
    }
  }
}

@Test @MainActor func resizingTheOverlayBottomToolbarPreservesTheScrollAndItsBottomToolbarControl() throws {
  _ = NSApplication.shared
  let state = BottomToolbarState()
  let host = NSHostingView(rootView: ScrollingWithBottomToolbar(state: state))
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

  settle()
  let scroll = try #require(toolbarDescendant(NSScrollView.self, in: host))
  let button = try #require(toolbarDescendant(NSButton.self, in: host))
  #expect(button.bounds.height == 44)
  state.height = 82
  settle()
  #expect(toolbarDescendant(NSButton.self, in: host) === button)
  #expect(toolbarDescendant(NSScrollView.self, in: host) === scroll)
  #expect(button.bounds.height == 82)
  // A welcome panel gives way to a thread when the first reply arrives.
  // The keyboard is attached to the control, not the contents of the transcript.
  for placement in [BloomBottomToolbarPlacement.inset, .overlay] {
    state.placement = placement
    state.keyboard = placement == .inset ? .visible : .follow
    state.edge = .soft
    settle()
    #expect(toolbarDescendant(NSButton.self, in: host) === button)
    #expect(toolbarDescendant(NSScrollView.self, in: host) === scroll)
  }
  let rect = button.convert(button.bounds, to: host)
  #expect(host.bounds.contains(rect))
  #expect(min(abs(rect.minY - host.bounds.minY), abs(rect.maxY - host.bounds.maxY)) < 1)
}
#endif

#if canImport(SwiftUI)
@Test @MainActor func theTopToolbarKeepsTheSearchBindingAndItsOtherToolbarControls() throws {
  var draft = "initial"
  let query = Binding(get: { draft }, set: { draft = $0 })
  let original = TopToolbar("Agents").bloomToolbarLeading(BloomUI.Button("Menu"))
  let topToolbar = original.search(Search(query).collapsible().placeholder("Find agents"))
  let search = try #require(topToolbar.searchField)
  #expect(original.searchField == nil && topToolbar.leading.count == 1)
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
