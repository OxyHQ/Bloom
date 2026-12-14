// `NavigationPanel(id:, active:, …) { content }` and `TabContent(of:) { tab in … }` on SwiftUI, as Android's `Navigation.kt` draws them
// (stdlib/Bloom/Navigation.bloom, docs/panel-navigation.mdx).
//
// - A panel tells the stacks drawn in it who they belong to (`BloomPanelHost`, in the environment): a `NavigationStack` in an inactive
//   panel leaves the app's router (`BloomRouter.current`, what a bare `push` drives) to the active one, and a touch in a panel makes its
//   stack the one a bare `push` drives (the panel the person last touched). The history a host keeps (`state:`, `onChange:`), the path a
//   panel starts from (`source:`) and the scroll places are held for the stacks; SwiftUI's stacks do not read them yet.
// - `TabContent` draws the tab in front of a tabs screen. Each tab drawn stays (its state, what it read, its lists' scroll); another tab
//   chosen takes it out of sight, of hit testing and of the accessibility tree. The tab that comes fades in (Material's fade through, 300ms
//   on the emphasized curve) over the one it replaces, which stays drawn under it until it is covered.
#if canImport(SwiftUI)
import SwiftUI
import Bloom

/// One screen of a history: its `key` is unique in the history and its `path` is the address the app's routes name (`/post/42`).
public struct HistoryEntry: Codable, Equatable, Hashable, Sendable {
  public let key: String
  public let path: String

  public init(key: String, path: String) {
    self.key = key
    self.path = path
  }
}

/// The history of one stack (`NavigationPanel`'s `state:`): its entries, oldest first, and the place of the screen in front.
public struct NavigationHistory: Codable, Equatable, Hashable, Sendable {
  public let entries: [HistoryEntry]
  public let index: Int

  public init(entries: [HistoryEntry], index: Int) {
    self.entries = entries
    self.index = index
  }

  /// The entry in front, none for an empty history.
  public var front: HistoryEntry? { entries.indices.contains(index) ? entries[index] : nil }
}

/// What a `NavigationPanel` tells the stacks drawn in it: its name, whether it is the active one, where it starts, and how the host
/// keeps and opens histories (Android's `PanelHost`).
@MainActor
public final class BloomPanelHost {
  public let id: String
  var active: () -> Bool = { true }
  public internal(set) var source: String?
  var state: (() -> NavigationHistory?)?
  var onChange: ((NavigationHistory) -> Void)?
  var openPanel: ((String) -> Void)?
  var scroll: (() -> OrderedDictionary<String, [Int]>?)?
  var onScroll: ((OrderedDictionary<String, [Int]>) -> Void)?
  /// The router of the stack drawn in the panel, once it has appeared.
  weak var router: BloomRouter?

  init(id: String) { self.id = id }

  /// Whether the person is in this panel (the one the system's Back and a bare `push` go to).
  public var isActive: Bool { active() }
  /// The history the host holds for the panel, none before its first change.
  public var history: NavigationHistory? { state?() }
  /// Opens `path` in a new panel of the host; false when the host has none.
  @discardableResult public func open(_ path: String) -> Bool {
    guard let openPanel else { return false }
    openPanel(path)
    return true
  }
  /// Tells the host the panel's stack moved to `history`.
  public func changed(_ history: NavigationHistory) { onChange?(history) }

  /// Makes the panel's stack the one a bare `push` drives.
  func claim() {
    if let router { BloomRouter.current = router }
  }
}

private struct BloomPanelHostKey: EnvironmentKey {
  static let defaultValue: BloomPanelHost? = nil
}

extension EnvironmentValues {
  /// The panel a view is drawn in (`NavigationPanel`), none outside any.
  public var bloomPanelHost: BloomPanelHost? {
    get { self[BloomPanelHostKey.self] }
    set { self[BloomPanelHostKey.self] = newValue }
  }
}

public struct NavigationPanel<Content: View>: View {
  let id: String
  let active: (() -> Bool)?
  let source: String?
  let state: (() -> NavigationHistory?)?
  let onChange: ((NavigationHistory) -> Void)?
  let openPanel: ((String) -> Void)?
  let scroll: (() -> OrderedDictionary<String, [Int]>?)?
  let onScroll: ((OrderedDictionary<String, [Int]>) -> Void)?
  let content: Content
  @State private var store = PanelHostStore()

  public init(
    id: String, active: (() -> Bool)? = nil, source: String? = nil, state: (() -> NavigationHistory?)? = nil,
    onChange: ((NavigationHistory) -> Void)? = nil, openPanel: ((String) -> Void)? = nil,
    scroll: (() -> OrderedDictionary<String, [Int]>?)? = nil, onScroll: ((OrderedDictionary<String, [Int]>) -> Void)? = nil,
    @ViewBuilder content: () -> Content
  ) {
    self.id = id
    self.active = active
    self.source = source
    self.state = state
    self.onChange = onChange
    self.openPanel = openPanel
    self.scroll = scroll
    self.onScroll = onScroll
    self.content = content()
  }

  public var body: some View {
    let host = store.host(id)
    host.active = active ?? { true }
    host.source = source
    host.state = state
    host.onChange = onChange
    host.openPanel = openPanel
    host.scroll = scroll
    host.onScroll = onScroll
    return content
      .environment(\.bloomPanelHost, host)
      // A touch in the panel makes its stack the one a bare `push` goes to.
      .simultaneousGesture(TapGesture().onEnded { host.claim() })
  }
}

/// The panel's host, made once per id (a panel drawn again keeps its stack's router).
@MainActor
private final class PanelHostStore {
  private var held: BloomPanelHost?
  func host(_ id: String) -> BloomPanelHost {
    if let held, held.id == id { return held }
    let made = BloomPanelHost(id: id)
    held = made
    return made
  }
}

/// The emphasized curve's fade through: 300ms, `cubic-bezier(0.2, 0, 0, 1)`.
enum TabContentMotion {
  static let seconds = 0.3
  static let fade = Animation.timingCurve(0.2, 0, 0, 1, duration: seconds)

  /// The tabs drawn so far once `value` is in front, in the order they were first shown.
  static func visited<T: Hashable>(_ visited: [T], showing value: T) -> [T] {
    visited.contains(value) ? visited : visited + [value]
  }
}

public struct TabContent<T: Hashable, Content: View>: View {
  let value: T
  let content: (T) -> Content
  @State private var visited: [T] = []
  @State private var under: T?
  @State private var fade = 1.0

  public init(of value: T, @ViewBuilder content: @escaping (T) -> Content) {
    self.value = value
    self.content = content
  }

  public var body: some View {
    // The first frame draws the tab in front before `visited` has recorded it.
    let tabs = TabContentMotion.visited(visited, showing: value)
    TabContentLayout(front: tabs.firstIndex(of: value) ?? 0) {
      ForEach(tabs, id: \.self) { tab in
        let shown = tab == value
        let placed = shown || tab == under
        content(tab)
          .opacity(shown ? fade : (placed ? 1 : 0))
          .zIndex(shown ? 1 : 0)
          .allowsHitTesting(shown)
          .accessibilityHidden(!shown)
          .environment(\.bloomInSight, shown)
      }
    }
    .onAppear { if visited.isEmpty { visited = [value] } }
    .onChange(of: value) { before, now in
      visited = TabContentMotion.visited(visited.isEmpty ? [before] : visited, showing: now)
      under = before
      fade = 0
      withAnimation(TabContentMotion.fade) {
        fade = 1
      } completion: {
        if under == before { under = nil }
      }
    }
  }
}

/// The tabs one over the other: the tab in front sizes the box, the others are laid out at its size (their scroll kept) and drawn
/// only while one fades out under the one coming.
struct TabContentLayout: Layout {
  let front: Int

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    guard subviews.indices.contains(front) else { return .zero }
    return subviews[front].sizeThatFits(proposal)
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    let size = ProposedViewSize(width: bounds.width, height: bounds.height)
    for subview in subviews {
      subview.place(at: bounds.origin, anchor: .topLeading, proposal: size)
    }
  }
}
#endif
