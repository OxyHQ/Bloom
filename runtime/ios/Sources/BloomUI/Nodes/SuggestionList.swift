// `SuggestionList(kind, rows, options)`: the rows offered under what is being typed (a `@mention`, a `/command` or a hashtag, an
// `:emoji`), Bloom's `SuggestionList` as Android draws it (runtime/android/so/oxy/bloom/ui/ComposerParts.kt), cross-checked with the
// DOM's (runtime/web/src/suggestion-list.ts):
//
// - **The list**: the card's fill, 16 round, 4 above and below its rows, as tall as its rows up to `maxHeight` (232) and scrolling
//   past it; a list with no rows draws nothing, unless it is `loading` ("Searching…") or `showEmpty` ("No results"), in the muted
//   text (`loadingLabel`, `emptyLabel` name them in the app's language).
// - **A row**: its leading mark 28 across, 10 from the text (a mention's picture, else its initial on the muted fill; a command's `/`
//   on the muted fill; an emoji itself), the `label` (body medium) with the `handle` beside it (muted), the `description` under them
//   (caption, muted), 12 in and 8 above and below; a heading (caption medium, muted) where `group` changes. The active row
//   (`activeIndex`, from the options or `.activeIndex`) is on the muted fill and is scrolled into view; a pointer over a row makes it
//   the active one and reports it (`onActiveIndexChange`). A press calls `onSelectSuggestion(row, index)`; a `disabled` row is
//   dimmed and takes none.
// - **The rows are the app's own structs**, read by these fields (as the DOM reads them): `id`, `label`, and the optional `handle`,
//   `description`, `emoji`, `group`, `avatar` and `disabled`. `ComposerSuggestion` is Bloom's own such row.
#if canImport(SwiftUI)
import SwiftUI
import Bloom

/// What a `SuggestionList` lists: the leading mark differs, the rows do not.
public enum SuggestionKind: String, Sendable, CaseIterable, ExpressibleByStringLiteral {
  case mention
  case command
  case emoji

  public init(stringLiteral value: String) { self = Self(rawValue: value) ?? .mention }
}

/// One row of a `SuggestionList` (Kotlin's `ComposerSuggestion`): any struct with these fields is one.
public struct ComposerSuggestion: Sendable, Hashable, Identifiable {
  public var id: String
  public var label: String
  public var handle: String?
  public var description: String?
  public var emoji: String?
  public var group: String?
  public var disabled: Bool
  /// A mention's picture (a URL or an Oxy file id); the initial on a muted disc without one.
  public var avatar: String?

  public init(id: String, label: String, handle: String? = nil, description: String? = nil, emoji: String? = nil,
              group: String? = nil, disabled: Bool = false, avatar: String? = nil) {
    self.id = id
    self.label = label
    self.handle = handle
    self.description = description
    self.emoji = emoji
    self.group = group
    self.disabled = disabled
    self.avatar = avatar
  }
}

/// A row's fields, read by name from the app's struct (the DOM's `SuggestionRow`).
struct SuggestionRowFields: Equatable {
  var id = ""
  var label = ""
  var handle: String?
  var description: String?
  var emoji: String?
  var group: String?
  var avatar: String?
  var disabled = false

  init(id: String = "", label: String = "", handle: String? = nil, description: String? = nil, emoji: String? = nil,
       group: String? = nil, avatar: String? = nil, disabled: Bool = false) {
    self.id = id
    self.label = label
    self.handle = handle
    self.description = description
    self.emoji = emoji
    self.group = group
    self.avatar = avatar
    self.disabled = disabled
  }

  /// `row`'s fields: Bloom's own row directly, any other struct by its stored properties' names (an absent or empty optional
  /// field is none).
  init(reading row: Any) {
    if let own = row as? ComposerSuggestion {
      self.init(
        id: own.id, label: own.label, handle: own.handle, description: own.description, emoji: own.emoji, group: own.group,
        avatar: own.avatar, disabled: own.disabled)
      return
    }
    self.init()
    for child in Mirror(reflecting: row).children {
      guard let name = child.label else { continue }
      let text = (child.value as? String).flatMap { $0.isEmpty ? nil : $0 }
      switch name {
      case "id": id = (child.value as? String) ?? (child.value as? CustomStringConvertible)?.description ?? ""
      case "label": label = (child.value as? String) ?? ""
      case "handle": handle = text
      case "description": description = text
      case "emoji": emoji = text
      case "group": group = text
      case "avatar": avatar = text
      case "disabled": disabled = (child.value as? Bool) ?? false
      default: break
      }
    }
  }
}

/// `SuggestionList`'s options record.
public struct SuggestionListOptions<Row>: BloomOptions {
  /// A row chosen: the row and its index.
  public var onSelectSuggestion: (@MainActor (Row, Int) -> Void)? = nil
  public var activeIndex: Int? = nil
  /// The row a pointer rests on, reported.
  public var onActiveIndexChange: (@MainActor (Int) -> Void)? = nil
  public var loading = false
  public var showEmpty = false
  /// The tallest the list grows before its rows scroll, in points.
  public var maxHeight: Double = 232
  public var loadingLabel: String? = nil
  public var emptyLabel: String? = nil
  /// What the list is named to VoiceOver.
  public var label: String? = nil
  public init() {}
}

/// `SuggestionList("mention", people, .with { o in o.onSelectSuggestion = { row, _ in pick(row) } })`.
public struct SuggestionList<Row>: View {
  let kind: SuggestionKind
  let rows: [Row]
  let options: SuggestionListOptions<Row>
  var ownActive: Int? = nil
  var ownLoading: Bool? = nil
  var shown = true
  var side: Tokens.ControlSize = .md
  @State private var hovered: Int? = nil
  @Environment(\.bloomPalette) private var palette

  public init(_ kind: SuggestionKind, _ rows: [Row], _ options: SuggestionListOptions<Row> = SuggestionListOptions<Row>()) {
    self.kind = kind
    self.rows = rows
    self.options = options
  }

  /// `.activeIndex(i)`: the marked row (over the options').
  public func activeIndex(_ index: Int?) -> Self { var l = self; l.ownActive = index; return l }
  /// `.loading()`: searching, over the options'.
  public func loading(_ value: Bool = true) -> Self { var l = self; l.ownLoading = value; return l }
  /// `.presented(open)`: drawn only while it is open.
  public func presented(_ value: Bool) -> Self { var l = self; l.shown = value; return l }
  public func presented(_ value: Binding<Bool>) -> Self { presented(value.wrappedValue) }
  public func size(_ size: Tokens.ControlSize) -> Self { var l = self; l.side = size; return l }

  /// The status line with no rows, or `nil` when there is nothing to say (the list then draws nothing).
  static func status(rows: Int, loading: Bool, showEmpty: Bool, loadingLabel: String?, emptyLabel: String?) -> String? {
    guard rows == 0 else { return nil }
    if loading { return loadingLabel ?? "Searching…" }
    if showEmpty { return emptyLabel ?? "No results" }
    return nil
  }

  /// The active row, within the rows (-1 for none).
  static func active(_ wanted: Int?, count: Int) -> Int {
    guard let wanted else { return -1 }
    return Swift.min(Swift.max(wanted, -1), count - 1)
  }

  public var body: some View {
    let loading = ownLoading ?? options.loading
    let status = Self.status(
      rows: rows.count, loading: loading, showEmpty: options.showEmpty, loadingLabel: options.loadingLabel,
      emptyLabel: options.emptyLabel)
    if shown, !rows.isEmpty || status != nil {
      let marked = Self.active(hovered ?? ownActive ?? options.activeIndex, count: rows.count)
      let fields = rows.map { SuggestionRowFields(reading: $0) }
      let content = SwiftUI.VStack(alignment: .leading, spacing: 0) {
        if let status {
          Text(status).bloomFont(.body).bloomForeground(BloomColor(.muted))
            .environment(\.bloomLiveRegion, .polite)
            .padding(.horizontal, 12)
            .padding(.vertical, 8)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        ForEach(Array(fields.enumerated()), id: \.offset) { index, row in
          if let group = row.group, group != (index > 0 ? fields[index - 1].group : nil) {
            Text(group).bloomFont(.caption1).bloomWeight(.medium).bloomForeground(BloomColor(.muted))
              .padding(.horizontal, 12)
              .padding(.vertical, 6)
              .accessibilityHidden(true)
          }
          SuggestionListRow(kind: kind, row: row, marked: index == marked) {
            guard !row.disabled else { return }
            options.onSelectSuggestion?(rows[index], index)
          }
          .id(index)
          .onHover { inside in
            guard inside, hovered != index else { return }
            hovered = index
            options.onActiveIndexChange?(index)
          }
        }
      }
      .padding(.vertical, 4)
      SwiftUI.ScrollViewReader { reader in
        ViewThatFits(in: .vertical) {
          content
          SwiftUI.ScrollView(.vertical) { content }
        }
        .onChange(of: marked) { _, now in
          if now >= 0 { reader.scrollTo(now) }
        }
      }
      .frame(maxWidth: .infinity)
      .frame(maxHeight: CGFloat(options.maxHeight))
      .background(palette.color(BloomColor(.card)), in: RoundedRectangle(cornerRadius: 16, style: .circular))
      .clipShape(RoundedRectangle(cornerRadius: 16, style: .circular))
      .accessibilityElement(children: .contain)
      .accessibilityLabel(options.label ?? "")
      .onChange(of: rows.count) { _, _ in hovered = nil }
    }
  }
}

/// One row: its mark, its label and handle, its description; a plain Button the width of the list.
struct SuggestionListRow: View {
  let kind: SuggestionKind
  let row: SuggestionRowFields
  let marked: Bool
  var prompt = false
  let choose: @MainActor () -> Void
  @Environment(\.bloomPalette) private var palette

  @ViewBuilder private var mark: some View {
    switch kind {
    case .emoji:
      if prompt && (row.emoji ?? "").isEmpty {
        Icon(.arrowRightUp).size(.sm)
      } else {
        Text(row.emoji ?? "").bloomFont(.title3)
      }
    case .command:
      disc(Text("/"))
    case .mention:
      if let avatar = row.avatar, !avatar.isEmpty {
        Avatar(avatar, row.label).size(28)
      } else {
        disc(Text(row.label.prefix(1).uppercased()))
      }
    }
  }

  private func disc(_ letter: Text) -> some View {
    letter.bloomFont(.caption1).bloomWeight(.semibold).bloomForeground(BloomColor(.muted))
      .frame(width: 28, height: 28)
      .background(palette.color(BloomColor(.mutedFill)), in: Circle())
  }

  var body: some View {
    let base = Button(action: choose) {
      SwiftUI.HStack(alignment: .center, spacing: 10) {
        mark.accessibilityHidden(true)
        SwiftUI.VStack(alignment: .leading, spacing: 0) {
          SwiftUI.HStack(alignment: .firstTextBaseline, spacing: 6) {
            Text(row.label).bloomFont(.body).bloomWeight(prompt ? .regular : .medium).bloomForeground(BloomColor(.foreground)).lines(prompt ? 2 : 1)
            if let handle = row.handle {
              Text(handle).bloomFont(.body).bloomWeight(.regular).bloomForeground(BloomColor(.muted)).lines(1)
                .layoutPriority(-1)
            }
          }
          if let description = row.description {
            Text(description).bloomFont(.caption1).bloomWeight(.regular).bloomForeground(BloomColor(.muted)).lines(1)
          }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
      }
      .padding(.vertical, 8)
    }
    .style(.plain)
    .fullWidth()
    .bloomCorner(0)
    .bloomDisabled(row.disabled)
    let button = marked ? base.bloomBackground(BloomColor(.mutedFill)) : base
    button.accessibilityAddTraits(marked ? .isSelected : [])
  }
}
#endif
