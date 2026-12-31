#if canImport(SwiftUI)
import SwiftUI
import Bloom

/// Each width includes its leading separator, except the first. Keep a readable suffix around the current page.
enum BreadcrumbFit {
  static let trigger: CGFloat = 44

  static func hidden(_ widths: [CGFloat], available: CGFloat) -> Int {
    guard widths.count > 1, available > 0, widths.reduce(0, +) > available, let current = widths.last else { return 0 }
    var room = available - trigger - min(current, max(64, available * 0.4))
    var count = widths.count - 1
    while count > 1 && widths[count - 1] <= room {
      room -= widths[count - 1]
      count -= 1
    }
    // Replacing a single short ancestor by an equally wide trigger saves no room. Keeping that ancestor
    // avoids alternating between the full title and a truncated title whose measured width now fits.
    return count == 1 && widths[0] <= trigger ? 0 : count
  }
}

private struct BreadcrumbMeasure: Equatable {
  let id: Namespace.ID
  let width: CGFloat
}

private enum BreadcrumbMeasures: PreferenceKey {
  static var defaultValue: [BreadcrumbMeasure] { [] }
  static func reduce(value: inout [BreadcrumbMeasure], nextValue: () -> [BreadcrumbMeasure]) {
    value.append(contentsOf: nextValue())
  }
}

/// The menu uses the live actions of the folded items, separate from the measurements kept by the trail.
private enum BreadcrumbMenu: PreferenceKey {
  static var defaultValue: [AnyView] { [] }
  static func reduce(value: inout [AnyView], nextValue: () -> [AnyView]) { value.append(contentsOf: nextValue()) }
}

private struct BreadcrumbScope {
  let size: Tokens.ControlSize
  let separator: AnyView?
  let first: Namespace.ID?
  let flexible: Namespace.ID?
  let folded: Set<Namespace.ID>
}

private enum BreadcrumbScopeKey: EnvironmentKey {
  static var defaultValue: BreadcrumbScope? { nil }
}

extension EnvironmentValues {
  fileprivate var breadcrumbScope: BreadcrumbScope? {
    get { self[BreadcrumbScopeKey.self] }
    set { self[BreadcrumbScopeKey.self] = newValue }
  }
}

/// A horizontally scrolling trail by default. With `.collapses()` the earliest ancestors move into a native menu.
public struct Breadcrumb: View {
  private let items: [AnyView]
  private var ownSize: Tokens.ControlSize?
  private var folds = false
  private var separator: AnyView?
  private var overflowLabel = "Show hidden pages"
  @Environment(\.bloomControlSize) private var inheritedSize
  @State private var measures: [BreadcrumbMeasure] = []
  @State private var available: CGFloat = 0

  public init<each Item: View>(_ crumbs: repeat each Item) {
    var views: [AnyView] = []
    repeat views.append(AnyView(each crumbs))
    items = views
  }

  public init<Items: View>(@ViewBuilder content: () -> Items) { items = [AnyView(content())] }
  public func size(_ size: Tokens.ControlSize) -> Self { var b = self; b.ownSize = size; return b }
  public func collapses(_ value: Bool = true) -> Self { var b = self; b.folds = value; return b }
  public func separatorView<V: View>(_ view: V) -> Self { var b = self; b.separator = AnyView(view); return b }
  public func labels(overflow: String? = nil) -> Self {
    var b = self
    if let overflow { b.overflowLabel = overflow }
    return b
  }

  public var body: some View {
    let hidden = folds ? BreadcrumbFit.hidden(measures.map(\.width), available: available) : 0
    let compactFirst = measures.first.map { $0.width <= BreadcrumbFit.trigger } ?? false
    let flexible = folds && (hidden > 0 || measures.count == 1 || compactFirst)
    let scope = BreadcrumbScope(size: ownSize ?? inheritedSize, separator: separator, first: measures.first?.id,
      flexible: flexible ? measures.last?.id : nil,
      folded: Set(measures.prefix(hidden).map(\.id)))
    let trail = SwiftUI.HStack(spacing: 0) {
      ForEach(items.indices, id: \.self) { items[$0] }
    }
    .environment(\.breadcrumbScope, scope)
    .onPreferenceChange(BreadcrumbMeasures.self) { [binding = $measures] value in binding.wrappedValue = value }

    if folds {
      trail
        .padding(.leading, hidden == 0 ? 0 : BreadcrumbFit.trigger)
        .frame(minWidth: 0, maxWidth: .infinity, alignment: .leading)
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { available = $0 }
        .overlayPreferenceValue(BreadcrumbMenu.self, alignment: .leading) { rows in
          if !rows.isEmpty {
            BloomPlatformMenu(Icon(.more).size(20).frame(width: BreadcrumbFit.trigger, height: 44)) {
              ForEach(rows.indices, id: \.self) { rows[$0] }
            }
            .accessibilityLabel(overflowLabel)
          }
        }
    } else {
      SwiftUI.ScrollView(.horizontal, showsIndicators: false) { trail }
        .scrollBounceBehavior(.basedOnSize, axes: .horizontal)
    }
  }
}

public struct BreadcrumbItem: View {
  private let title: String?
  private let custom: AnyView?
  private var leading: AnyView?
  private var glyph: Glyph?
  private var ownSize: Tokens.ControlSize?
  private var href: String?
  private var current = false
  private var unavailable = false
  private var action: (@MainActor () -> Void)?
  private var related: AnyView?
  @Environment(\.breadcrumbScope) private var scope
  @Environment(\.openURL) private var openURL
  @Namespace private var key

  public init(_ title: String) { self.title = title; custom = nil }
  public init<V: View>(_ view: V) { title = nil; custom = AnyView(view) }
  public func size(_ size: Tokens.ControlSize) -> Self { var i = self; i.ownSize = size; return i }
  public func icon(_ value: Glyph) -> Self { var i = self; i.glyph = value; return i }
  public func prefix<V: View>(_ view: V) -> Self { var i = self; i.leading = AnyView(view); return i }
  public func link(_ value: String) -> Self { var i = self; i.href = value; return i }
  public func active(_ value: Bool?) -> Self { var i = self; i.current = value == true; return i }
  public func bloomDisabled(_ value: Bool = true) -> Self { var i = self; i.unavailable = value; return i }
  public func bloomOnPress(_ run: @escaping @MainActor () -> Void) -> Self { var i = self; i.action = run; return i }
  public func hoverMenu<Rows: View>(@ViewBuilder _ rows: () -> Rows) -> Self {
    var i = self; i.related = AnyView(rows()); return i
  }

  private var interactive: Bool { !current && (action != nil || href != nil) }

  func activate() {
    guard interactive, !unavailable else { return }
    if let action { action() } else if let href, let url = URL(string: href) { openURL(url) }
  }

  public var body: some View {
    let step = SwiftUI.HStack(spacing: 0) {
      if let scope, let first = scope.first, first != key {
        SwiftUI.Group {
          if let separator = scope.separator { separator } else {
            Icon(.arrowRightS).size(12).bloomForeground(BloomColor(.muted)).flipsForRightToLeftLayoutDirection(true)
          }
        }
        .padding(.horizontal, scope.size == .xs ? 2 : 4)
        .fixedSize()
        .accessibilityHidden(true)
      }
      control
    }
    .fixedSize(horizontal: scope?.flexible != key, vertical: true)
    .background {
      if scope != nil {
        GeometryReader { proxy in
          SwiftUI.Color.clear.preference(key: BreadcrumbMeasures.self, value: [BreadcrumbMeasure(id: key, width: proxy.size.width)])
        }
      }
    }

    if scope?.folded.contains(key) == true {
      // Keep measuring the intrinsic width of folded steps so a wider viewport can restore them.
      step.hidden().frame(width: 0, height: 0)
        .preference(key: BreadcrumbMenu.self, value: [AnyView(menuRow)])
    } else {
      step
    }
  }

  @ViewBuilder private var menuRow: some View {
    if let title {
      BloomMenuItem(title).icon(glyph).bloomDisabled(!interactive || unavailable).bloomOnPress(activate)
    } else {
      SwiftUI.Button(action: activate) { custom }.disabled(!interactive || unavailable)
    }
  }

  @ViewBuilder private var control: some View {
    let item = SwiftUI.Group {
      if interactive {
        SwiftUI.Button(action: activate) { label }.buttonStyle(.plain).disabled(unavailable).bloomControlFrame()
      } else {
        label.accessibilityElement(children: .combine).accessibilityAddTraits(current ? .isSelected : [])
      }
    }
    if let related, !unavailable { item.contextMenu { related } } else { item }
  }

  private var label: some View {
    let size = ownSize ?? scope?.size ?? .md
    let font: Tokens.Font = switch size {
    case .xs: .caption1
    case .sm: .body2
    case .md: .body
    case .lg, .xl: .headline
    }
    let iconSize: Double = size == .xs ? 14 : (size == .lg || size == .xl ? 20 : 16)
    return SwiftUI.HStack(spacing: 6) {
      leading
      if let glyph { Icon(glyph).size(iconSize) }
      if let title { Text(title).bloomFont(font).lines(1) } else { custom }
    }
    .bloomForeground(BloomColor(current || interactive ? .foreground : .muted))
    .padding(.horizontal, 4)
    .frame(minWidth: 44, minHeight: 44)
    .contentShape(Rectangle())
  }
}
#endif
