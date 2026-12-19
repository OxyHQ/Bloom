// `ScrollView` and `VirtualList`: a scroll of content, and a list of rows drawn as they come
// into view (UICollectionView-backed `List`: rows are reused, so 500 rows cost what a screen of
// them does). No separators, no insets, no cell background: a row draws itself, as with
// FlashList today. The row closure takes `VirtualListRow<T>` (`item`, `index`) on every backend.
#if canImport(SwiftUI)
import SwiftUI
import Bloom

public struct ScrollView<Content: View>: View {
  let content: Content
  var indicators = true
  /// `.contentGrows()`: the content at least as tall as the scroll's own box (a short page still fills it).
  var grows = false
  /// `.refreshable({ refreshing, onRefresh })`: a pull past the top refreshes.
  var refresh: BloomRefreshOptions?
  /// `.onEndReached(load, threshold)`: once the end is within `endThreshold` viewports of what shows, once for each height of the
  /// content (Views.kt's `ScrollView`).
  var endReached: (@MainActor () -> Void)?
  var endThreshold = 0.5
  /// `.spacing(.md)`: the room between the views of its content (Views.kt's `contentSpacing`).
  var gap: CGFloat = 0
  /// `.keyboardTaps(.handled)`: what a tap in it does to the keyboard (`BloomKeyboardTaps`).
  var taps: Tokens.KeyboardTaps?
  @State private var reachedHeight: CGFloat = -1

  public init(@ViewBuilder content: () -> Content) { self.content = content() }

  public var body: some View {
    Group {
      if grows || endReached != nil {
        // The scroll's own box, for the content's least height and the end's distance, from the first frame.
        GeometryReader { box in scroll(viewport: box.size.height) }
      } else {
        scroll(viewport: nil)
      }
    }
    .modifier(BloomRefreshing(options: refresh))
    .modifier(BloomKeyboardTaps(mode: taps))
  }

  private func scroll(viewport: CGFloat?) -> some View {
    SwiftUI.ScrollView(.vertical, showsIndicators: indicators) {
      BloomFlexLayout(axis: .vertical, gap: gap) { content }
        .frame(minHeight: grows ? viewport : nil, alignment: .top)
        // The offset for the chrome over it (the top toolbar's scrim), on every iOS: the content's
        // top in the scroll view's own space.
        .background {
          GeometryReader { proxy in
            SwiftUI.Color.clear.preference(
              key: BloomScrollOffsetKey.self, value: -Double(proxy.frame(in: .named(ScrollSpace.name)).minY))
              .preference(key: BloomScrollContentFrameKey.self, value: endReached == nil ? nil : proxy.frame(in: .named(ScrollSpace.name)))
          }
        }
    }
    .coordinateSpace(name: ScrollSpace.name)
    .onPreferenceChange(BloomScrollContentFrameKey.self) { frame in
      MainActor.assumeIsolated {
        guard let frame, let viewport, let endReached else { return }
        let remaining = frame.maxY - viewport
        guard remaining <= CGFloat(endThreshold) * viewport, reachedHeight != frame.height else { return }
        reachedHeight = frame.height
        endReached()
      }
    }
  }

  public func contentGrows(_ value: Bool = true) -> Self { var s = self; s.grows = value; return s }
  public func refreshable(_ options: BloomRefreshOptions) -> Self { var s = self; s.refresh = options; return s }
  public func onEndReached(_ action: (@MainActor () -> Void)?, _ threshold: Double = 0.5) -> Self {
    var s = self; s.endReached = action; s.endThreshold = threshold; return s
  }
  /// `.keyboardTaps(.handled)`: React Native's `keyboardShouldPersistTaps`, as Android's ([BloomKeyboardTaps]).
  public func keyboardTaps(_ value: Tokens.KeyboardTaps) -> Self { var s = self; s.taps = value; return s }
  /// `.spacing(.md)`: the room between the views of its content.
  public func spacing(_ token: Tokens.Space) -> Self { spacing(token.value) }
  public func spacing(_ points: Double) -> Self { var s = self; s.gap = CGFloat(points); return s }
  /// `.focusScrollAnchor(.bottom)`: where Android and the web hold the view a key's focus is on (`docs/tv.mdx` §2); iOS and tvOS take
  /// the system's focus scrolling.
  public func focusScrollAnchor(_ value: Tokens.FocusScrollAnchor) -> Self { self }
}

/// `.keyboardTaps(…)` (React Native's `keyboardShouldPersistTaps`): what a tap in a scroll does to the keyboard while it is up. `always`: it
/// stays up (UIKit's own). `handled`: a tap nothing in the scroll takes (the room behind its views) puts it away; a control's reaches the
/// control and the keyboard stays. `never`: every tap puts it away, and still reaches what is under it.
struct BloomKeyboardTaps: ViewModifier {
  let mode: Tokens.KeyboardTaps?

  func body(content: Content) -> some View {
    switch mode {
    case .handled?:
      content.background {
        SwiftUI.Color.clear.contentShape(Rectangle()).onTapGesture { bloomPutKeyboardAway() }
      }
    case .never?:
      content.simultaneousGesture(TapGesture().onEnded { bloomPutKeyboardAway() })
    default:
      content
    }
  }
}

/// The keyboard put away: the first responder (the field being edited) resigns.
@MainActor func bloomPutKeyboardAway() {
  #if canImport(UIKit)
  UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
  #endif
}

/// The content's frame in the scroll's space (nil: nobody listens), for `.onEndReached`.
private struct BloomScrollContentFrameKey: PreferenceKey {
  static var defaultValue: CGRect? { nil }
  static func reduce(value: inout CGRect?, nextValue: () -> CGRect?) { value = value ?? nextValue() }
}

/// `.refreshable({ refreshing, onRefresh, onPull })`'s record: `onRefresh` starts a refresh, and the system's spinner stays until
/// `refreshing` is false again. With `onPull` the app draws the pull with a view of its own (a toolbar's logo): it is told the pull's
/// progress (0 to 1 at the threshold, held at 1 from a release past it until `refreshing`, 0 then) and the system draws no spinner.
public struct BloomRefreshOptions: BloomOptions {
  public var refreshing = false
  public var onRefresh: (() -> Void)?
  public var onPull: ((Double) -> Void)?
  public init() {}
}

/// How far past the top a pull goes before a release refreshes (an app's own indicator; Android's and the web's 64).
let bloomPullRest = 64.0

/// How far a pull (the scroll's overscroll past its top, in points) is to its threshold: 0 at rest, 1 at it and past it.
func bloomPullProgress(_ overscroll: Double, rest: Double = bloomPullRest) -> Double {
  guard rest > 0, overscroll.isFinite else { return 0 }
  return Swift.min(1, Swift.max(0, overscroll / rest))
}

/// A pull to refresh drawn by the app's own view (`onPull`), from the scroll's own geometry and phase (iOS 18): the overscroll past the top
/// while the finger is down (and as it springs back) is the progress, and a release past the threshold runs `onRefresh`. A haptic ticks
/// as the threshold is crossed. Nothing is drawn here.
@available(iOS 18.0, macOS 15.0, *)
struct BloomPullIndicator: ViewModifier {
  let refreshing: Bool
  let onRefresh: (() -> Void)?
  let onPull: (Double) -> Void
  @State private var progress = 0.0
  @State private var pulling = false
  @State private var requested = false
  @State private var told = 0.0
  @State private var ticks = 0

  private func tell(_ now: Double) {
    guard now != told else { return }
    told = now
    onPull(now)
  }

  func body(content: Content) -> some View {
    content
      .onScrollGeometryChange(for: Double.self) { geometry in
        Swift.max(0, -Double(geometry.contentOffset.y + geometry.contentInsets.top))
      } action: { _, overscroll in
        let now = bloomPullProgress(overscroll)
        if now >= 1, progress < 1, pulling { ticks += 1 }
        progress = now
        if !pulling || requested || refreshing { return }
        tell(now)
        if now == 0 { pulling = false }
      }
      .onScrollPhaseChange { old, new in
        if new == .interacting, !requested, !refreshing { pulling = true }
        guard old == .interacting, new != .interacting, pulling else { return }
        if progress >= 1, let onRefresh {
          requested = true
          tell(1)
          onRefresh()
          // The app may never say it is refreshing (an action done at once): not for ever.
          Task { @MainActor in
            try? await Task.sleep(nanoseconds: 1_000_000_000)
            if requested, !refreshing {
              requested = false
              pulling = false
              tell(0)
            }
          }
        }
      }
      .onChange(of: refreshing) { _, now in
        if now {
          requested = false
          pulling = false
        }
        tell(0)
      }
      .sensoryFeedback(.impact(weight: .light), trigger: ticks)
  }
}

/// Holds the system's pull to refresh until the app says it is done (`refreshing` back to false).
@MainActor final class BloomRefreshGate {
  var refreshing = false
  var action: (() -> Void)?
  private var waiters: [CheckedContinuation<Void, Never>] = []

  func hold(_ action: (() -> Void)?) { self.action = action }

  func update(_ now: Bool) {
    refreshing = now
    guard !now else { return }
    let done = waiters
    waiters = []
    for waiter in done { waiter.resume() }
  }

  func run() async {
    action?()
    // A refresh that sets `refreshing` from a task of its own has a moment to say so.
    try? await Task.sleep(nanoseconds: 150_000_000)
    guard refreshing else { return }
    await withCheckedContinuation { waiters.append($0) }
  }
}

/// SwiftUI's pull to refresh, driven by a `BloomRefreshOptions` (nothing without an `onRefresh`); with `onPull` (iOS 18), the app's own
/// indicator instead of the system's spinner (`BloomPullIndicator`).
struct BloomRefreshing: ViewModifier {
  let options: BloomRefreshOptions?
  @State private var gate = BloomRefreshGate()

  func body(content: Content) -> some View {
    if let options, options.onRefresh != nil {
      if let onPull = options.onPull {
        if #available(iOS 18.0, macOS 15.0, *) {
          content.modifier(BloomPullIndicator(refreshing: options.refreshing, onRefresh: options.onRefresh, onPull: onPull))
        } else {
          system(content, options)
        }
      } else {
        system(content, options)
      }
    } else {
      content
    }
  }

  /// The system's pull to refresh and spinner, held until the app says it is done.
  private func system(_ content: Content, _ options: BloomRefreshOptions) -> some View {
    let _ = gate.hold(options.onRefresh)
    return content
      .refreshable { [gate] in await gate.run() }
      .onChange(of: options.refreshing, initial: true) { _, now in gate.update(now) }
  }
}

/// `ScrollArea { … }.axis(.horizontal)`: content that scrolls along its axis (a media strip).
public struct ScrollArea<Content: View>: View {
  let content: Content
  var direction: Tokens.Axis = .vertical
  var indicators = true
  var dismissal: Tokens.KeyboardDismiss?
  var anchorsAtEnd = false
  var awayFromBottom: (@MainActor (Bool) -> Void)?
  var endRequest: Binding<Bool>?
  var taps: Tokens.KeyboardTaps?

  public init(@ViewBuilder content: () -> Content) { self.content = content() }

  /// `.defaultScrollAnchor(.bottom)`: SwiftUI's own: it starts at its end and keeps the end in view as the content grows while the reader is
  /// there (a command's output).
  public func defaultScrollAnchor(_ anchor: Tokens.ScrollAnchor) -> Self { var s = self; s.anchorsAtEnd = anchor == .bottom; return s }
  /// `.onAwayFromBottom { away in … }`: told when its end leaves its view (more than a line from it) and comes back (iOS 18's scroll
  /// geometry; an earlier system tells nothing).
  public func onAwayFromBottom(_ action: (@MainActor (Bool) -> Void)?) -> Self { var s = self; s.awayFromBottom = action; return s }
  /// `.scrollToEnd($jump)`: a request: written true, it goes to its end (animated), then false is written back.
  public func scrollToEnd(_ request: Binding<Bool>) -> Self { var s = self; s.endRequest = request; return s }

  public func axis(_ axis: Tokens.Axis) -> Self { var s = self; s.direction = axis; return s }

  public func scrollbar(_ visible: Bool) -> Self { var s = self; s.indicators = visible; return s }
  /// `.scrollbar(.never)`: the token's visibility (`never` hides the indicators; the system shows them while scrolling otherwise).
  public func scrollbar(_ visibility: Tokens.ScrollbarVisibility) -> Self { scrollbar(visibility != .never) }
  /// `.keyboardTaps(.handled)`: what a tap in it does to the keyboard (`BloomKeyboardTaps`).
  public func keyboardTaps(_ value: Tokens.KeyboardTaps) -> Self { var s = self; s.taps = value; return s }
  /// `.scrollDismissesKeyboard(.interactively)`: SwiftUI's own, set on the scroll.
  public func scrollDismissesKeyboard(_ value: Tokens.KeyboardDismiss) -> Self { var s = self; s.dismissal = value; return s }
  /// `.restorationKey(id)`: the web's scroll restored by key; a SwiftUI scroll keeps its offset while its view lives.
  public func restorationKey(_ key: String) -> Self { self }
  /// `.focusScrollAnchor(.bottom)`: where Android and the web hold the view a key's focus is on; iOS and tvOS take the system's.
  public func focusScrollAnchor(_ value: Tokens.FocusScrollAnchor) -> Self { self }
  /// `.scrollbarSide(…)`, `.size(…)`: a desktop scrollbar's; the system's indicator is drawn.
  public func scrollbarSide(_ side: Tokens.ScrollbarSide) -> Self { self }
  public func size(_ size: Tokens.ScrollbarSize) -> Self { self }

  public var body: some View {
    let mode: ScrollDismissesKeyboardMode = switch dismissal {
    case .never: .never
    case .immediately: .immediately
    case .interactively: .interactively
    case nil: .automatic
    }
    Group {
      if direction == .horizontal {
        SwiftUI.ScrollView(.horizontal, showsIndicators: indicators) {
          BloomFlexLayout(axis: .horizontal) { content }
        }
      } else if anchorsAtEnd || awayFromBottom != nil || endRequest != nil {
        ScrollViewReader { proxy in
          SwiftUI.ScrollView(.vertical, showsIndicators: indicators) {
            VStack(spacing: 0) {
              content
              Color.clear.frame(height: 1).id(ScrollAreaEnd.id)
            }
          }
          .defaultScrollAnchor(anchorsAtEnd ? .bottom : .top)
          .modifier(ScrollAreaEnd(away: awayFromBottom))
          .onChange(of: endRequest?.wrappedValue ?? false) { _, asked in
            guard asked else { return }
            withAnimation { proxy.scrollTo(ScrollAreaEnd.id, anchor: .bottom) }
            if let endRequest { endRequest.wrappedValue = false }
          }
        }
      } else {
        ScrollView { content }
      }
    }
    .scrollDismissesKeyboard(mode)
    .modifier(BloomKeyboardTaps(mode: taps))
  }
}

/// A `ScrollArea`'s end: its mark's id, and whether the reader is more than a line from it, told when that changes (iOS 18's scroll geometry).
struct ScrollAreaEnd: ViewModifier {
  static let id = "bloom.scrollArea.end"
  /// How far from its end a scroll may be and the reader still be at it: a line, as the web's and Compose's.
  static let slack: CGFloat = 24
  let away: (@MainActor (Bool) -> Void)?

  func body(content: Content) -> some View {
    if let away {
      if #available(iOS 18.0, macOS 15.0, tvOS 18.0, *) {
        content.onScrollGeometryChange(for: Bool.self) { geometry in
          geometry.contentSize.height - (geometry.contentOffset.y + geometry.containerSize.height) > Self.slack
        } action: { _, now in
          away(now)
        }
      } else {
        content
      }
    } else {
      content
    }
  }
}

enum ScrollSpace {
  static let name = "bloom.scroll"
}

/// A row of a `VirtualList`: the item and its position; `row.name` reads `row.item.name`.
@dynamicMemberLookup
public struct VirtualListRow<Item> {
  public let item: Item
  public let index: Int

  public subscript<Value>(dynamicMember path: KeyPath<Item, Value>) -> Value { item[keyPath: path] }
}

/// `VirtualList(items) { row in … }` (Views.kt's `VirtualList`). Its slots are rows of their own, as FlashList draws them:
/// `.headerContent(v)` before the first row and `.footerContent(v)` after the last, and `.emptyState(v)` between them when there
/// are no rows. `.onEndReached(load, threshold)` runs once the last row in view is within `threshold` viewports of the end, once
/// for each length of the list. `.stickyIndices([0])`: those rows (by their index among the rows; the header slot is not one) stay
/// pinned at the list's top once scrolled to, each until the next pushes it off. `.refreshable({ refreshing, onRefresh })`: a pull
/// past the top refreshes. `.contentMaxWidth(664)`: every row's widest, centred (a chat's reading column).
/// `.scrollTargetBehavior(.paging)`: a row a page, with `.scrollPosition(id:)`'s binding as the page in front. On a list that does
/// not page, `.scrollPosition(id:)` is a request: the row whose id is written is scrolled to the top (animated) and the list writes
/// `nil` back once it has, so writing the same id again scrolls again; an id no row has yet waits for the rows to arrive.
public struct VirtualList<Item, Row: View>: View {
  let items: [Item]
  let row: (VirtualListRow<Item>) -> Row
  var id: (Int, Item) -> AnyHashable
  var header: AnyView?
  var footer: AnyView?
  var empty: AnyView?
  var floating: AnyView?
  var columnWidth: Double?
  var position: Binding<String?>?
  var refresh: BloomRefreshOptions?
  var endReached: (@MainActor () -> Void)?
  var endThreshold = 0.5
  var sticky: [Int] = []
  var paging = false
  var estimatedSize: Double?
  var anchorsAtEnd = false
  var awayFromBottom: (@MainActor (Bool) -> Void)?
  /// `.spacing(.md)`: the room between its items (its header, each row, its footer), Views.kt's `spacing`.
  var gap: Double = 0
  /// `.keyboardTaps(.handled)`: what a tap in it does to the keyboard (`BloomKeyboardTaps`).
  var taps: Tokens.KeyboardTaps?

  /// Rows keyed by position.
  public init(_ items: [Item], @ViewBuilder _ row: @escaping (VirtualListRow<Item>) -> Row) {
    self.items = items
    self.row = row
    self.id = { i, _ in AnyHashable(i) }
  }

  /// Rows keyed by `id`, so an insertion or a move keeps each row's state.
  public init(_ items: [Item], @ViewBuilder _ row: @escaping (VirtualListRow<Item>) -> Row) where Item: Identifiable {
    self.items = items
    self.row = row
    self.id = { _, item in AnyHashable(item.id) }
  }

  /// `VirtualList(people.enumerated()) { i, person in … }`: each row handed its index and item.
  public init<T>(_ pairs: [(Int, T)], @ViewBuilder _ row: @escaping (Int, T) -> Row) where Item == (Int, T) {
    self.items = pairs
    self.row = { r in row(r.item.0, r.item.1) }
    self.id = { i, _ in AnyHashable(i) }
  }

  /// The same, keyed by each item's `id`.
  public init<T: Identifiable>(_ pairs: [(Int, T)], @ViewBuilder _ row: @escaping (Int, T) -> Row) where Item == (Int, T) {
    self.items = pairs
    self.row = { r in row(r.item.0, r.item.1) }
    self.id = { _, pair in AnyHashable(pair.1.id) }
  }

  @State private var offset = 0.0
  @State private var reachedCount = -1
  @State private var viewport: CGFloat = 0
  /// The screen's top chrome stack (ADR 0020, ChromeStack.swift), made by its top toolbar.
  @Environment(\.bloomChromeStack) private var screenStack
  /// The list's own stack where no top toolbar made one for its screen: its foot is the top of the list's safe area.
  @State private var ownStack = BloomChromeStack()
  /// The first sticky row, a member of the stack pinned under the toolbar.
  @State private var pinned = BloomChromeMember()
  /// The list as a scroller of the screen.
  @State private var scroller = BloomChromeScroll()
  @Namespace private var listSpace

  private var stack: BloomChromeStack { screenStack ?? ownStack }

  /// The app draws the pull (`onPull`, `BloomPullIndicator`): the overscroll is a stretch of the stack's foot.
  private var drawsOwnPull: Bool {
    guard let refresh, refresh.onRefresh != nil, refresh.onPull != nil else { return false }
    if #available(iOS 18.0, macOS 15.0, *) { return true }
    return false
  }

  private var legacyOffset: Bool {
    if #available(iOS 18, macOS 15, *) { return false }
    return true
  }

  struct Entry: Identifiable {
    let id: AnyHashable
    let index: Int
  }

  public var body: some View {
    let entries = items.indices.map { Entry(id: id($0, items[$0]), index: $0) }
    Group {
      if paging { pages(entries) } else { list(entries) }
    }
    .modifier(BloomRefreshing(options: refresh))
    .modifier(BloomKeyboardTaps(mode: taps))
    // `.floatingContent(v)`: over the list, on the stack's floating line (`BloomStackState.line`, the web's and Android's): under the
    // navigation bar, or at the foot of the list's first sticky row wherever it is on screen (a profile's tab strip: under it in the flow,
    // under it once it is pinned), never over it, and under a view that is top content (`.floatingContentAnchor()`, a composer under the
    // strip) while it is on screen; centred, no room, no fill.
    .overlay(alignment: .top) {
      if let floating { BloomFloatingLine(view: floating, stack: stack) }
    }
    // The list's own stack's foot: the top of its safe area (where its sticky rows are held).
    .onGeometryChange(for: Double.self) { Double($0.frame(in: .global).minY + $0.safeAreaInsets.top) } action: { ownStack.foot = $0 }
    .environment(\.bloomChromeStack, stack)
  }

  private func list(_ entries: [Entry]) -> some View {
    ScrollViewReader { proxy in
      List {
        if sticky.isEmpty {
          leadingSlots(entries)
          ForEach(entries) { entryRow($0) }
          trailingSlot
        } else {
          let parts = bloomStickySegments(count: entries.count, sticky: sticky)
          SwiftUI.Section {
            leadingSlots(entries)
            ForEach(entries[parts.lead]) { entryRow($0) }
          }
          .listSectionSeparator(.hidden)
          ForEach(parts.sections, id: \.head) { part in
            // The first sticky row is the stack's member: where it is drawn, and its flow place from the row under it.
            let member = part.head == parts.sections.first?.head ? pinned : nil
            SwiftUI.Section {
              ForEach(entries[part.rows]) { entry in
                entryRow(entry).modifier(BloomChromeFollower(member: entry.index == part.rows.first ? member : nil))
              }
            } header: {
              entryRow(entries[part.head]).modifier(BloomChromePinnedRow(member: member))
            }
            .listSectionSeparator(.hidden)
          }
          SwiftUI.Section { trailingSlot }
            .listSectionSeparator(.hidden)
        }
      }
      .listStyle(.plain)
      // A row is as tall as it draws itself (a plain list's rows are 44 at least).
      .environment(\.defaultMinListRowHeight, 0)
      .modifier(BloomListRowSpacing(gap: gap))
      .coordinateSpace(name: listSpace)
      .onPreferenceChange(FirstVisibleRowTop.self) { top in
        guard legacyOffset else { return }
        // Off-screen rows are recycled. Once the first row leaves, the list still owns
        // a downward drag until it returns to its top. Modern OSes report exact geometry.
        offset = top.map { max(0, -$0) } ?? (items.isEmpty ? 0 : 1)
      }
      .scrollContentBackground(.hidden)
      .bloomReportsScrollOffset($offset)
      .onChange(of: offset, initial: true) { _, y in scroller.scrolled(to: y, pulls: drawsOwnPull) }
      .modifier(BloomChromeScrollJoin(scroll: scroller))
      .modifier(BloomChromeJoin(member: pinned, kind: .pinned))
      .background {
        GeometryReader { box in
          SwiftUI.Color.clear
            .onAppear { viewport = box.size.height }
            .onChange(of: box.size.height) { _, height in viewport = height }
        }
      }
      // `.defaultScrollAnchor(.bottom)`: SwiftUI's own, the list opening at its end and holding it as rows arrive there.
      .defaultScrollAnchor(anchorsAtEnd ? .bottom : .top)
      .onAppear { seek(proxy, entries) }
      .onChange(of: position?.wrappedValue) { seek(proxy, entries) }
      .onChange(of: entries.count) { seek(proxy, entries) }
      // The page's request to go back to its very top (ScrollToTop.swift): to the header when there is one, so it and the tabs in it come
      // back into sight above the first row, else to the first row.
      // `@Environment(\.scrollTo)` finds its rows there by their ids, a row not drawn yet included, and takes it to the top of the view, as
      // `.scrollPosition(id:)` does (at once under Reduce Motion).
      .modifier(BloomScrollTargetRegistration(
        atTop: { offset <= 0.5 },
        toTop: {
          let top: AnyHashable? = header != nil ? AnyHashable(BloomListTop.header) : entries.first?.id
          if let top { withAnimation { proxy.scrollTo(top, anchor: .top) } }
        },
        rows: entries.map(\.id),
        toRow: { row, animated in
          if animated { withAnimation { proxy.scrollTo(row, anchor: .top) } } else { proxy.scrollTo(row, anchor: .top) }
        }))
    }
  }

  @ViewBuilder private func leadingSlots(_ entries: [Entry]) -> some View {
    if let header { header.modifier(BloomListRowChrome()).id(BloomListTop.header) }
    if entries.isEmpty, let empty { empty.modifier(BloomListRowChrome()) }
  }

  /// The footer, or (for `.onEndReached`) a line of no height: either says the end is in view.
  @ViewBuilder private var trailingSlot: some View {
    if footer != nil || endReached != nil {
      Group {
        if let footer { footer } else { SwiftUI.Color.clear.frame(height: 0) }
      }
      .onAppear { reachEnd() }
      .modifier(BloomListRowChrome())
    }
  }

  private func entryRow(_ entry: Entry) -> some View {
    row(VirtualListRow(item: items[entry.index], index: entry.index))
      .modifier(BloomListColumn(maxWidth: columnWidth))
      // `.onAwayFromBottom`: the last row leaving the list's view and coming back.
      .onAppear { if entry.index == items.count - 1 { awayFromBottom?(false) } }
      .onDisappear { if entry.index == items.count - 1 { awayFromBottom?(true) } }
      .background {
        if legacyOffset && entry.index == 0 {
          GeometryReader { proxy in
            SwiftUI.Color.clear.preference(key: FirstVisibleRowTop.self, value: proxy.frame(in: .named(listSpace)).minY)
          }
        }
      }
      .onAppear {
        let ahead = bloomEndLookahead(threshold: endThreshold, viewport: Double(viewport), rowSize: estimatedSize)
        if entry.index >= items.count - 1 - ahead { reachEnd() }
      }
      .modifier(BloomListRowChrome())
  }

  private func pages(_ entries: [Entry]) -> some View {
    let page = Binding<AnyHashable?>(
      get: { position?.wrappedValue.map { AnyHashable($0) } },
      set: { value in position?.wrappedValue = value?.base as? String }
    )
    return SwiftUI.ScrollView(.vertical) {
      LazyVStack(spacing: 0) {
        ForEach(entries) { entry in
          row(VirtualListRow(item: items[entry.index], index: entry.index))
            .containerRelativeFrame([.horizontal, .vertical])
            .id(entry.id)
            .onAppear {
              // A page a viewport: `threshold` pages from the end.
              if entry.index >= items.count - 1 - Int(endThreshold.rounded(.up)) { reachEnd() }
            }
        }
      }
      .scrollTargetLayout()
    }
    .scrollTargetBehavior(.paging)
    .scrollIndicators(.hidden)
    .scrollPosition(id: page)
  }

  /// Once for each length of the list.
  private func reachEnd() {
    guard let endReached, reachedCount != items.count else { return }
    reachedCount = items.count
    endReached()
  }

  /// `.scrollPosition(id:)` on a list that does not page: the row asked for to the top, then the request cleared.
  private func seek(_ proxy: ScrollViewProxy, _ entries: [Entry]) {
    guard let position, let target = position.wrappedValue else { return }
    let key = AnyHashable(target)
    guard let entry = entries.first(where: { $0.id == key }) else { return }
    withAnimation { proxy.scrollTo(entry.id, anchor: .top) }
    position.wrappedValue = nil
  }

  /// `.headerContent(v)`: before the first row.
  public func headerContent<V: View>(_ view: V) -> Self { var l = self; l.header = AnyView(view); return l }
  /// `.footerContent(v)`: after the last row.
  public func footerContent<V: View>(_ view: V) -> Self { var l = self; l.footer = AnyView(view); return l }
  /// `.emptyState(v)`: between the header and the footer while there are no rows.
  public func emptyState<V: View>(_ view: V) -> Self { var l = self; l.empty = AnyView(view); return l }
  /// `.floatingContent(v)`: a view floating over the rows under the navigation bar (an "N new posts" pill): it takes no room and paints nothing of its own.
  public func floatingContent<V: View>(_ view: V) -> Self { var l = self; l.floating = AnyView(view); return l }
  /// `.headerFitsContent()`: the header slot as tall as it draws itself, which every slot of a SwiftUI list already is.
  public func headerFitsContent(_ value: Bool = true) -> Self { self }
  /// `.contentMaxWidth(664)`: every row at most this wide, centred in the list.
  public func contentMaxWidth(_ points: Double) -> Self { var l = self; l.columnWidth = points; return l }
  /// `.scrollPosition(id: $row)`: see the type's notes.
  public func scrollPosition(id: Binding<String?>) -> Self { var l = self; l.position = id; return l }
  /// `.refreshable({ refreshing, onRefresh })`: a pull past the top refreshes until `refreshing` is false.
  public func refreshable(_ options: BloomRefreshOptions) -> Self { var l = self; l.refresh = options; return l }
  /// `.onEndReached(load, threshold)`: `load` once the end is within `threshold` viewports, once for each length of the list.
  public func onEndReached(_ action: (@MainActor () -> Void)?, _ threshold: Double = 0.5) -> Self {
    var l = self; l.endReached = action; l.endThreshold = threshold; return l
  }
  /// `.stickyIndices([0])`: those rows pinned at the top once scrolled to.
  public func stickyIndices(_ indices: [Int]?) -> Self { var l = self; l.sticky = indices ?? []; return l }
  /// `.itemKey { item, index in … }`: each row's key, for items that are not `Identifiable`.
  public func itemKey(_ key: @escaping (Item, Int) -> String) -> Self {
    var l = self; l.id = { i, item in AnyHashable(key(item, i)) }; return l
  }
  /// `.itemType { item, index in … }`: the kind of each row. A SwiftUI list reuses its cells by itself.
  public func itemType<Kind>(_ type: @escaping (Item, Int) -> Kind) -> Self { self }
  /// `.estimatedItemSize(96)`: a row's height before it is drawn (how far ahead `.onEndReached` looks).
  public func estimatedItemSize(_ points: Double) -> Self { var l = self; l.estimatedSize = points; return l }
  /// `.keyboardNavigation(.rows)`: a SwiftUI list's rows already move focus with a keyboard.
  public func keyboardNavigation(_ mode: Tokens.KeyboardNavigation) -> Self { self }
  /// `.defaultScrollAnchor(.bottom)`: the list starts at its end (a conversation), SwiftUI's `defaultScrollAnchor`.
  public func defaultScrollAnchor(_ anchor: Tokens.ScrollAnchor) -> Self { var l = self; l.anchorsAtEnd = anchor == .bottom; return l }
  /// `.onAwayFromBottom { away in … }`: told when the list's last row leaves its view and comes back.
  public func onAwayFromBottom(_ action: (@MainActor (Bool) -> Void)?) -> Self { var l = self; l.awayFromBottom = action; return l }
  /// `.spacing(.md)`: the room between its items.
  public func spacing(_ token: Tokens.Space) -> Self { spacing(token.value) }
  public func spacing(_ points: Double) -> Self { var l = self; l.gap = points; return l }
  /// `.keyboardTaps(.handled)`: what a tap in it does to the keyboard (`BloomKeyboardTaps`).
  public func keyboardTaps(_ value: Tokens.KeyboardTaps) -> Self { var l = self; l.taps = value; return l }
  /// `.scrollTargetBehavior(.paging)`: a row a page.
  public func scrollTargetBehavior(_ behavior: Tokens.ScrollTargetBehavior) -> Self { var l = self; l.paging = true; return l }
}

/// How many rows before the last `.onEndReached` already runs from: `threshold` viewports of rows of `rowSize` (80 when not said).
func bloomEndLookahead(threshold: Double, viewport: Double, rowSize: Double?) -> Int {
  let size = (rowSize ?? 80) > 0 ? (rowSize ?? 80) : 80
  guard threshold > 0, viewport > 0 else { return 0 }
  return Int((threshold * viewport / size).rounded(.up))
}

extension View {
  /// `.floatingContentAnchor()`: the view is top content of its screen's chrome stack (ADR 0020): the floating view of the list it is in
  /// (`.floatingContent`, an "N new posts" pill) hangs from the view's foot while it is on screen, never over it, and from the sticky row's
  /// foot once the view has gone up under it (`BloomStackState.line`).
  public func bloomFloatingContentAnchor() -> some View {
    modifier(BloomChromeContent())
  }
}

/// A list's floating view, on its stack's floating line (where it is on screen, from the list's top).
private struct BloomFloatingLine: View {
  let view: AnyView
  let stack: BloomChromeStack

  var body: some View {
    let line = stack.lineTop
    GeometryReader { box in
      view
        .frame(maxWidth: .infinity)
        .padding(.top, max(0, CGFloat(line) - box.frame(in: .global).minY))
    }
  }
}

/// The list's first sticky row as its screen's stack reads it: where it is drawn, the member a `Collapsible` that is the row folds, and the
/// surface it paints as the stack fills (transparent at rest). Another sticky row is as it draws itself.
private struct BloomChromePinnedRow: ViewModifier {
  let member: BloomChromeMember?
  @Environment(\.bloomChromeStack) private var stack
  @Environment(\.bloomPalette) private var palette

  func body(content: Content) -> some View {
    if let member {
      content
        .environment(\.bloomChromeMember, member)
        .background { palette.color(BloomColor(.surfaceFill)).opacity(stack?.fill(of: member) ?? 0) }
        .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { member.drawn($0) }
        .onDisappear { member.drawn(nil) }
    } else {
      content
    }
  }
}

/// The row right under the list's first sticky row: its top is where the sticky row's flow place ends.
private struct BloomChromeFollower: ViewModifier {
  let member: BloomChromeMember?

  func body(content: Content) -> some View {
    if let member {
      content
        .onGeometryChange(for: Double.self) { Double($0.frame(in: .global).minY) } action: { member.followed(at: $0) }
        .onDisappear { member.followed(at: nil) }
    } else {
      content
    }
  }
}

/// A list's rows cut at its sticky rows: the rows before the first (`lead`), then each sticky row (`head`) with the rows up to the
/// next (`rows`). Indices out of range or repeated are dropped.
struct BloomStickySegments: Equatable {
  struct Part: Equatable {
    let head: Int
    let rows: Range<Int>
  }
  let lead: Range<Int>
  let sections: [Part]
}

func bloomStickySegments(count: Int, sticky: [Int]) -> BloomStickySegments {
  let heads = Array(Set(sticky.filter { $0 >= 0 && $0 < count })).sorted()
  guard let first = heads.first else { return BloomStickySegments(lead: 0..<count, sections: []) }
  var parts: [BloomStickySegments.Part] = []
  for (n, head) in heads.enumerated() {
    let end = n + 1 < heads.count ? heads[n + 1] : count
    parts.append(BloomStickySegments.Part(head: head, rows: (head + 1)..<end))
  }
  return BloomStickySegments(lead: 0..<first, sections: parts)
}

/// No separators, no insets, no cell background: a row draws itself.
/// A list's `.spacing`: the system's room between its rows (iOS's `listRowSpacing`; a Mac's list has none).
private struct BloomListRowSpacing: ViewModifier {
  let gap: Double

  func body(content: Content) -> some View {
    #if os(iOS) || os(visionOS)
    content.listRowSpacing(gap > 0 ? CGFloat(gap) : nil)
    #else
    content
    #endif
  }
}

private struct BloomListRowChrome: ViewModifier {
  func body(content: Content) -> some View {
    content
      .listRowInsets(EdgeInsets())
      .listRowSeparator(.hidden)
      .listRowBackground(SwiftUI.Color.clear)
  }
}

/// `.contentMaxWidth(w)`: the row at most `w` wide, centred in the list's width.
private struct BloomListColumn: ViewModifier {
  let maxWidth: Double?

  func body(content: Content) -> some View {
    if let maxWidth {
      content.frame(maxWidth: CGFloat(maxWidth)).frame(maxWidth: .infinity)
    } else {
      content
    }
  }
}

private struct FirstVisibleRowTop: PreferenceKey {
  static let defaultValue: CGFloat? = nil
  static func reduce(value: inout CGFloat?, nextValue: () -> CGFloat?) { value = value ?? nextValue() }
}
#endif

/// The id of a list's header slot: where the page's request to go back to its top scrolls to (ScrollToTop.swift).
enum BloomListTop: Hashable { case header }
