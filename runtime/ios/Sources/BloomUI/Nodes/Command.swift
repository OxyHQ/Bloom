#if canImport(SwiftUI)
import SwiftUI
import Bloom

/// The record passed to a palette's custom filter. The subtitle is its description.
public struct BloomCommandItem: Sendable {
  public internal(set) var id: String
  public let label: String
  public internal(set) var description = ""
  public internal(set) var keywords: [String] = []
  public internal(set) var shortcut = ""
  public internal(set) var group: String?
}

struct CommandEntry {
  var record: BloomCommandItem
  var icon: Glyph?
  var disabled = false
  var action: (@MainActor () -> Void)?
}

/// Collect the declarations in view order. This works with SwiftUI's ForEach, branches and nested builders without
/// inspecting their types or keeping a second registration list that could outlive the view or its press closure.
private struct CommandEntries: PreferenceKey {
  static var defaultValue: [CommandEntry] { [] }
  static func reduce(value: inout [CommandEntry], nextValue: () -> [CommandEntry]) { value.append(contentsOf: nextValue()) }
}

public struct CommandItem: View {
  var entry: CommandEntry

  public init(_ label: String) { entry = CommandEntry(record: BloomCommandItem(id: label, label: label)) }
  public func id(_ value: String) -> Self { var row = self; row.entry.record.id = value; return row }
  public func icon(_ value: Glyph) -> Self { var row = self; row.entry.icon = value; return row }
  public func bloomSubtitle(_ value: String?) -> Self { var row = self; row.entry.record.description = value ?? ""; return row }
  public func keywords(_ words: [String]) -> Self { var row = self; row.entry.record.keywords = words; return row }
  public func keywords(_ words: String...) -> Self { keywords(words) }
  public func shortcut(_ value: String) -> Self { var row = self; row.entry.record.shortcut = value; return row }
  public func bloomDisabled(_ value: Bool = true) -> Self { var row = self; row.entry.disabled = value; return row }
  public func bloomOnPress(_ action: @escaping @MainActor () -> Void) -> Self { var row = self; row.entry.action = action; return row }
  public func bloomOnPress(_ action: (@MainActor () -> Void)?) -> Self { var row = self; row.entry.action = action; return row }

  public var body: some View {
    SwiftUI.Color.clear.preference(key: CommandEntries.self, value: [entry])
  }
}

/// Both forms emitted for palette children, the positional rows and a trailing view builder.
private struct CommandChildren: View {
  let children: [AnyView]

  init<each Child: View>(_ rows: repeat each Child) {
    var views: [AnyView] = []
    repeat views.append(AnyView(each rows))
    children = views
  }

  var body: some View {
    SwiftUI.ZStack {
      ForEach(children.indices, id: \.self) { children[$0] }
    }
  }
}

public struct CommandGroup: View {
  private let title: String
  private let rows: CommandChildren

  public init<each Item: View>(_ title: String, _ items: repeat each Item) {
    self.title = title
    rows = CommandChildren(repeat each items)
  }

  public init<Items: View>(_ title: String, @ViewBuilder content: () -> Items) {
    self.title = title
    rows = CommandChildren(content())
  }

  public var body: some View {
    rows.transformPreference(CommandEntries.self) { [title] entries in
      for index in entries.indices { entries[index].record.group = title }
    }
  }
}

/// Group labels are attached to the first visible result, while disabled results remain visible but unreachable.
/// Counting occurrences before filtering also keeps two commands with the same default label independently selectable.
struct CommandResults {
  struct ID: Hashable {
    let name: String
    let occurrence: Int
  }

  struct Row: Identifiable {
    let id: ID
    let entry: CommandEntry
    let heading: String?
  }

  let rows: [Row]
  let enabled: [Row]

  @MainActor init(_ entries: [CommandEntry], query: String, filter: Command.Filter? = nil) {
    let needle = query.trimmingCharacters(in: .whitespacesAndNewlines)
    var occurrences: [String: Int] = [:]
    var previousGroup: String?
    var matches: [Row] = []
    for entry in entries {
      let record = entry.record
      let id = ID(name: record.id, occurrence: occurrences[record.id, default: 0])
      occurrences[record.id, default: 0] += 1
      if let filter {
        guard filter(record, query) else { continue }
      } else if !needle.isEmpty {
        let words = [record.label, record.description] + record.keywords
        guard words.contains(where: { $0.localizedCaseInsensitiveContains(needle) }) else { continue }
      }
      let heading = previousGroup == record.group ? nil : record.group
      matches.append(Row(id: id, entry: entry, heading: heading))
      previousGroup = record.group
    }
    rows = matches
    enabled = matches.filter { !$0.entry.disabled }
  }

  func active(_ selection: ID?) -> Row? {
    enabled.first { $0.id == selection } ?? enabled.first
  }

  func move(_ selection: ID?, by step: Int) -> ID? {
    guard !enabled.isEmpty else { return nil }
    let position = enabled.firstIndex { $0.id == selection } ?? 0
    return enabled[(position + step + enabled.count) % enabled.count].id
  }
}

/// The palette is a Bloom dialog. Its chosen action runs after the dialog leaves so it can open a new presentation.
public struct Command: View {
  public typealias Filter = @MainActor (BloomCommandItem, String) -> Bool

  private let rows: CommandChildren
  private var open: Binding<Bool> = .constant(false)
  private var search: Binding<String>?
  private var hint = "Type a command or search…"
  private var empty = "No results found."
  private var matches: Filter?
  private var identifier = ""
  @State private var exits = DialogActions()
  @State private var ownQuery = ""

  public init<each Row: View>(_ items: repeat each Row) { rows = CommandChildren(repeat each items) }
  public init<Content: View>(@ViewBuilder content: () -> Content) { rows = CommandChildren(content()) }

  public func presented(_ value: Binding<Bool>) -> Self { var c = self; c.open = value; return c }
  public func query(_ value: Binding<String>) -> Self { var c = self; c.search = value; return c }
  public func placeholder(_ value: String) -> Self { var c = self; c.hint = value; return c }
  public func emptyLabel(_ value: String) -> Self { var c = self; c.empty = value; return c }
  public func filter(_ predicate: @escaping Filter) -> Self { var c = self; c.matches = predicate; return c }
  public func bloomTestID(_ value: String) -> Self { var c = self; c.identifier = value; return c }

  public var body: some View {
    let query = search ?? $ownQuery
    rows.frame(width: 0, height: 0)
      .overlayPreferenceValue(CommandEntries.self) { entries in
        Dialog {
          CommandPalette(entries: entries, query: query, hint: hint, empty: empty, filter: matches) { entry in
            guard open.wrappedValue, !entry.disabled else { return }
            exits.press(closes: true, action: entry.action) { open.wrappedValue = false }
          }
        }
        .presented(open)
        .bloomLabel("Command palette")
        .bloomTestID(identifier)
        .bloomPadding(0)
        .bloomFrame(maxWidth: 560)
        .onDismissed { exits.gone(nil) }
      }
      .onChange(of: open.wrappedValue, initial: true) { _, shown in
        if shown { query.wrappedValue = "" }
      }
  }
}

private struct CommandPalette: View {
  let entries: [CommandEntry]
  @Binding var query: String
  let hint: String
  let empty: String
  let filter: Command.Filter?
  let choose: @MainActor (CommandEntry) -> Void
  @FocusState private var focused: Bool
  @State private var selection: CommandResults.ID?
  @Environment(\.bloomPalette) private var palette
  @Environment(\.bloomSheetDismiss) private var dismiss

  var body: some View {
    let results = CommandResults(entries, query: query, filter: filter)
    let active = results.active(selection)
    SwiftUI.VStack(spacing: 0) {
      SwiftUI.HStack(spacing: 12) {
        Icon(.search).size(20).bloomForeground(BloomColor(.muted))
        SwiftUI.TextField(hint, text: $query)
          .textFieldStyle(.plain)
          .font(BloomTextStyle.step(.body).font)
          .foregroundStyle(palette.color(.foreground))
          .modifier(BloomSecureTraits(capitalization: .some(.none), correction: false, content: nil))
          .focused($focused)
          .modifier(FocusWhenPresented(enabled: true) { focused = true })
          .submitLabel(.search)
          .onSubmit { if let active { choose(active.entry) } }
          .onKeyPress(keys: [.upArrow, .downArrow, .home, .end, .escape]) { press in
            switch press.key {
            case .escape: dismiss?()
            case .upArrow: selection = results.move(selection, by: -1)
            case .downArrow: selection = results.move(selection, by: 1)
            case .home where press.modifiers.isEmpty: selection = results.enabled.first?.id
            case .end where press.modifiers.isEmpty: selection = results.enabled.last?.id
            default: return .ignored
            }
            return .handled
          }
          .accessibilityLabel(hint)
      }
      .padding(.horizontal, 16)
      .frame(minHeight: 52)
      SwiftUI.Divider()
      if results.rows.isEmpty {
        Text(empty).bloomFont(14).bloomLeading(20).bloomForeground(BloomColor(.muted))
          .padding(.horizontal, 16).padding(.vertical, 24)
      } else {
        let list = SwiftUI.VStack(alignment: .leading, spacing: 0) {
          ForEach(results.rows) { row in
            if let heading = row.heading {
              Text(heading).bloomFont(12).bloomLeading(16).bloomWeight(.semibold).bloomForeground(BloomColor(.muted))
                .padding(.horizontal, 12).padding(.top, 8).padding(.bottom, 4)
                .accessibilityAddTraits(.isHeader)
            }
            CommandRow(entry: row.entry, active: row.id == active?.id, choose: choose)
              .onHover { if $0 && !row.entry.disabled { selection = row.id } }
              .id(row.id)
          }
        }
        .padding(8)
        ViewThatFits(in: .vertical) {
          list.fixedSize(horizontal: false, vertical: true)
          SwiftUI.ScrollViewReader { scroll in
            SwiftUI.ScrollView { list }
              .onChange(of: active?.id, initial: true) { _, id in
                if let id { scroll.scrollTo(id) }
              }
          }
        }
        // Let a short result set report its ideal height to the sheet. Long lists still get a finite scroll viewport.
        .frame(maxHeight: 360, alignment: .top)
        .fixedSize(horizontal: false, vertical: true)
      }
    }
    .onChange(of: active?.id) { _, id in selection = id }
  }
}

private struct CommandRow: View {
  let entry: CommandEntry
  let active: Bool
  let choose: @MainActor (CommandEntry) -> Void
  @Environment(\.bloomPalette) private var palette

  var body: some View {
    let record = entry.record
    SwiftUI.Button { choose(entry) } label: {
      SwiftUI.HStack(spacing: 12) {
        if let glyph = entry.icon { Icon(glyph).size(20).bloomForeground(BloomColor(.muted)) }
        SwiftUI.VStack(alignment: .leading, spacing: 0) {
          Text(record.label).bloomFont(14).bloomLeading(20).bloomWeight(.medium)
          if !record.description.isEmpty {
            Text(record.description).bloomFont(13).bloomLeading(18).bloomForeground(BloomColor(.muted))
          }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        if !record.shortcut.isEmpty {
          Text(record.shortcut).bloomFont(12).bloomLeading(16).bloomForeground(BloomColor(.muted))
            .padding(.horizontal, 6).padding(.vertical, 2)
            .overlay { RoundedRectangle(cornerRadius: 6).strokeBorder(palette.color(.border), lineWidth: 0.5) }
        }
      }
      .padding(.horizontal, 12).padding(.vertical, 8)
      .frame(minHeight: 44)
      .contentShape(Rectangle())
      .background(active ? palette.color(.mutedFill) : .clear, in: RoundedRectangle(cornerRadius: 10))
    }
    .buttonStyle(.plain)
    .disabled(entry.disabled)
    .accessibilityAddTraits(active ? .isSelected : [])
  }
}
#endif
