#if canImport(SwiftUI)
import SwiftUI
import Testing
@testable import BloomUI
#if canImport(AppKit)
import AppKit
#endif

@MainActor @Suite struct CommandTests {
  @Test func appleKeyCaps() {
    #expect(BloomKeyCaps.labels("Mod+Shift+Z") == ["⇧⌘Z"])
    #expect(BloomKeyCaps.labels("ctrl+alt+mod+k") == ["⌃⌥⌘K"])
    #expect(BloomKeyCaps.labels("g h") == ["G", "H"])
    #expect(BloomKeyCaps.labels("Meta+ArrowRight Esc Return") == ["⌘→", "⎋", "↩"])
    #expect(BloomKeyCaps.labels("Shift+? Alt++ Mod+F24") == ["⇧?", "⌥+", "⌘F24"])
    #expect(BloomKeyCaps.labels(" ") == ["Space"])
    #expect(BloomKeyCaps.labels("Mod+F25") == ["Mod+F25"])
    #expect(BloomKeyCaps.labels("keep this text") == ["keep this text"])
  }

  @Test func matchesSubtitleAndKeywordsWithoutLosingDisabledOrDuplicateRows() {
    var first = CommandItem("Open").bloomSubtitle("Documents").entry
    var hidden = CommandItem("Archive").entry
    var second = CommandItem("Open").keywords("new", "create").bloomDisabled().entry
    first.record.group = "Pages"
    hidden.record.group = "Files"
    second.record.group = "Actions"
    let all = [first, hidden, second]
    let results = CommandResults(all, query: "  oPen  ")
    #expect(results.rows.map(\.heading) == ["Pages", "Actions"])
    #expect(results.rows.count == 2)
    #expect(results.enabled.count == 1)
    #expect(CommandResults(all, query: "Doc").enabled.first?.id == results.enabled.first?.id)
    let onlyDisabled = CommandResults(all, query: "CREATE")
    #expect(onlyDisabled.rows.first?.id == results.rows.last?.id)
    #expect(onlyDisabled.active(nil) == nil)
    #expect(onlyDisabled.move(nil, by: -1) == nil)
    #expect(CommandResults(all, query: "no match").rows.isEmpty)
  }

  @Test func navigationWrapsAndSkipsDisabledCommands() {
    let entries = [CommandItem("One").entry, CommandItem("Two").bloomDisabled().entry, CommandItem("Three").entry]
    let results = CommandResults(entries, query: "")
    #expect(results.active(nil)?.id.name == "One")
    #expect(results.move(nil, by: -1)?.name == "Three")
    #expect(results.move(nil, by: 1)?.name == "Three")
    #expect(results.move(results.enabled.last?.id, by: 1)?.name == "One")
    #expect(results.active(results.rows[1].id)?.id.name == "One")
  }

  @Test func entryRetainsItsIdentityAndActionUntilDismissal() {
    var events: [String] = []
    let row = CommandItem("Search").id("lookup").icon(.search).keywords(["find"]).shortcut("/")
      .bloomOnPress { events.append("run") }
    let results = CommandResults([row.entry], query: " raw ") { item, query in
      item.label == "Search" && item.shortcut == "/" && item.keywords == ["find"] && query == " raw "
    }
    #expect(results.active(nil)?.id.name == "lookup")
    let exits = DialogActions()
    exits.press(closes: true, action: results.active(nil)?.entry.action) { events.append("close") }
    #expect(events == ["close"])
    exits.gone(nil)
    exits.gone(nil)
    #expect(events == ["close", "run"])
  }

  #if canImport(AppKit)
  @Test func thePaletteResetsItsQueryAndFitsTheFilteredCommand() async throws {
    _ = NSApplication.shared
    let state = CommandFixtureState()
    let host = NSHostingView(rootView: BloomThemeProvider(scheme: .light) { CommandFixture(state: state) })
    let window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 320, height: 600),
      styleMask: [.borderless], backing: .buffered, defer: false)
    window.isReleasedWhenClosed = false
    window.contentView = host
    window.orderBack(nil)
    defer { window.close() }
    func waitFor(_ query: String) async throws {
      for _ in 0..<100 {
        host.layoutSubtreeIfNeeded()
        if state.records[query]?.count == 24 { return }
        try await Task.sleep(for: .milliseconds(20))
      }
      Issue.record("The live SwiftUI palette did not collect every row for its current query")
    }
    state.open = true
    try await waitFor("")
    #expect(state.query == "")
    #expect(Array((state.records[""] ?? []).prefix(4)) == ["Pages:Home", "Pages:Tasks", "Actions:Copy", "-:Quit"])
    try await Task.sleep(for: .milliseconds(650))
    state.query = "Tasks"
    try await waitFor("Tasks")
    try await Task.sleep(for: .milliseconds(800))
    // A single 44 pt result now sits directly above the bottom sheet margin. A list that reserves its
    // entire 360 pt viewport for this one row would centre the row out of reach of this tap.
    for kind in [NSEvent.EventType.leftMouseDown, .leftMouseUp] {
      let event = try #require(NSEvent.mouseEvent(with: kind, location: CGPoint(x: 100, y: 46), modifierFlags: [],
        timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber,
        context: nil, eventNumber: 0, clickCount: 1, pressure: kind == .leftMouseUp ? 0 : 1))
      window.sendEvent(event)
    }
    for _ in 0..<100 {
      if !state.actions.isEmpty { break }
      try await Task.sleep(for: .milliseconds(20))
    }
    #expect(state.open == false)
    #expect(state.actions == ["Tasks"])
  }
  #endif
}

#if canImport(AppKit)
@MainActor private final class CommandFixtureState: ObservableObject {
  @Published var open = false
  @Published var query = "old"
  var actions: [String] = []
  var records: [String: [String]] = [:]
}

private struct CommandFixture: View {
  @ObservedObject var state: CommandFixtureState
  var body: some View {
    SwiftUI.VStack {
      Kbd("Mod+K")
      Kbd("g h").size(.sm)
      Command(
        CommandGroup("Pages") {
          ForEach(["Home", "Tasks"], id: \.self) { page in
            CommandItem(page).id(page).icon(.home).keywords([page]).bloomOnPress { state.actions.append(page) }
          }
        },
        CommandGroup("Actions", CommandItem("Copy").bloomDisabled(true)),
        CommandItem("Quit"),
        CommandGroup("Long") {
          ForEach(0..<20, id: \.self) { i in CommandItem("Row \(i)") }
        }
      )
      .placeholder("Search").emptyLabel("No matches")
      .query($state.query)
      .filter { item, text in
        let name = "\(item.group ?? "-"):\(item.id)"
        if state.records[text]?.contains(name) != true { state.records[text, default: []].append(name) }
        return text.isEmpty || item.label.contains(text)
      }
      .presented($state.open)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity)
    .bloomSheetHost()
  }
}
#endif
#endif
