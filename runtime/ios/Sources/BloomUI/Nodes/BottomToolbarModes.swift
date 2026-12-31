// The bottom toolbar's modes on SwiftUI (`docs/toolbar-contract.md` §10): one toolbar for the whole app, owned by the stack
// (`NavigationStack`'s `BottomToolbarHost`) or drawn by the app (`BottomBar`), built once and morphed between `.tabs`, `.docked`,
// `.search`, `.reply` and `.hidden` as the screen in front changes. The screen publishes what it wants by preference
// (`.bloomBottomToolbar(mode)`, `.bloomScreenBottomToolbar`, a full-screen presentation's `bloomCoversBottomToolbar`); the stack tags
// each screen with its depth, so the screen in front speaks, and the toolbar publishes its live inset (`\.bloomBottomToolbarInset`).
//
// The morph: one island of Bloom's glass whose width, height and corners move together on the bar's motion (250 ms on
// cubic-bezier(0.2, 0.8, 0.2, 1), at once under Reduce Motion), its content crossfading in the same cell, and one companion button
// beside it (search or the FAB in `.tabs`, × in `.search`, Send in `.reply`). With destinations, the reply and its Send occupy
// a second row above the folding island. On iOS 26 the island and the companion are one
// `GlassEffectContainer` whose glass the system morphs (`glassEffectID`); before, `matchedGeometryEffect` moves them.
#if canImport(SwiftUI)
import SwiftUI
import Bloom
import Observation

// ---- what the screen asks --------------------------------------------------------------------

/// What the screens of a stack ask of its bottom toolbar, as the stack reads it: the screen in front's mode (none says nothing, `.tabs`),
/// whether it draws its own bar in the tabs' place (`.bottomToolbar(view, options)`, `{ tabs: true }` keeping the tabs under it), and
/// whether a full-screen presentation is up. Equal requests lay the toolbar out alike: the modes' handlers are read live where the
/// toolbar is drawn, not compared.
public struct BloomBottomToolbarRequest: Equatable, Sendable {
  public var mode: BottomToolbarMode?
  /// Read live by the toolbar's overlay, like the mode's handlers. A palette change preserves the current layout.
  var palette: BloomPalette?
  /// The screen draws its own bottom toolbar (`.bottomToolbar(view, options)`), in the tabs' place.
  public var ownBar = false
  /// `{ tabs: true }`: the screen's own bar stands over the tabs, which stay.
  public var keepsTabs = false
  /// A full-screen presentation is up (`.fullScreenCover`, `Gallery`, a full-screen `BottomSheet`, a video in full screen).
  public var covered = false
  /// The screen's place in its stack (0 the root); the deepest speaks. -1 is no screen.
  var depth = -1

  public init(mode: BottomToolbarMode? = nil, ownBar: Bool = false, keepsTabs: Bool = false, covered: Bool = false) {
    self.mode = mode
    self.ownBar = ownBar
    self.keepsTabs = keepsTabs
    self.covered = covered
  }

  public static func == (a: Self, b: Self) -> Bool {
    a.ownBar == b.ownBar && a.keepsTabs == b.keepsTabs && a.covered == b.covered && a.depth == b.depth
      && a.palette?.scheme == b.palette?.scheme && a.palette?.rgba("surfaceFill") == b.palette?.rgba("surfaceFill")
      && a.palette?.rgba("primary") == b.palette?.rgba("primary") && a.palette?.rgba("text") == b.palette?.rgba("text")
      && BottomToolbarDigest(a.mode) == BottomToolbarDigest(b.mode)
  }
}

/// What of a mode the toolbar's layout and paint depend on (its handlers are not compared).
struct BottomToolbarDigest: Equatable {
  let kind: BottomToolbarKind?
  let prompt: String
  let text: String
  let picture: DestinationAvatar?
  let actions: [String]
  let submits: Bool
  let expands: Bool
  let busy: Bool

  init(_ mode: BottomToolbarMode?) {
    kind = mode?.kind
    prompt = mode?.prompt ?? ""
    text = mode?.text ?? ""
    picture = mode?.picture
    actions = mode?.actions.map { $0.icon + "\u{1F}" + $0.label } ?? []
    submits = mode?.submit != nil
    expands = mode?.expand != nil
    busy = mode?.busy ?? false
  }
}

/// The screens' requests: the deepest screen's wins; a presentation anywhere covers the toolbar.
public struct BloomBottomToolbarKey: PreferenceKey {
  public static var defaultValue: BloomBottomToolbarRequest { BloomBottomToolbarRequest() }
  public static func reduce(value: inout BloomBottomToolbarRequest, nextValue: () -> BloomBottomToolbarRequest) {
    let next = nextValue()
    let covered = value.covered || next.covered
    if next.depth > value.depth {
      value = next
    } else if next.depth == value.depth {
      value.mode = value.mode ?? next.mode
      value.palette = value.palette ?? next.palette
      value.ownBar = value.ownBar || next.ownBar
      value.keepsTabs = value.keepsTabs || next.keepsTabs
    }
    value.covered = covered
  }
}

extension View {
  /// `.bottomToolbar(mode)`: what this screen asks of the app's bottom toolbar (the tabs, none, the tabs over a full-bleed page, a search
  /// field or a reply composer on the island). The outermost declaration of a screen is its mode.
  public func bloomBottomToolbar(_ mode: BottomToolbarMode) -> some View {
    transformPreference(BloomBottomToolbarKey.self) { $0.mode = mode }
  }

  /// A full-screen presentation of this view (`.fullScreenCover`, `Gallery`, a full-screen sheet, a video in full screen): while
  /// `presented`, the app's bottom toolbar goes as `.hidden` does, and comes back as it closes.
  public func bloomCoversBottomToolbar(_ presented: Bool) -> some View {
    transformPreference(BloomBottomToolbarKey.self) { $0.covered = $0.covered || presented }
  }

  /// The stack's own: the screen's place in it, so the screen in front speaks for the toolbar.
  func bloomBottomToolbarDepth(_ depth: Int) -> some View {
    transformPreference(BloomBottomToolbarKey.self) { $0.depth = depth }
  }

  /// What is not the stack's screen (a page of a tab that is not in front, a detached sheet's content) asks nothing of its toolbar; a
  /// presentation it holds up still covers it.
  func bloomBottomToolbarSilenced(_ silenced: Bool = true) -> some View {
    transformPreference(BloomBottomToolbarKey.self) { request in
      if silenced { request = BloomBottomToolbarRequest(covered: request.covered) }
    }
  }
}

// ---- what the toolbar gives back -----------------------------------------------------------------

private struct BottomToolbarInsetKey: EnvironmentKey { static let defaultValue = 0.0 }
private struct BloomSearchReplacesTabs: EnvironmentKey { static let defaultValue = false }
private struct BottomToolbarHoldsFootKey: EnvironmentKey { static let defaultValue = false }

extension EnvironmentValues {
  /// The navigator renders the search field in place of a local tab rail.
  var bloomSearchReplacesTabs: Bool {
    get { self[BloomSearchReplacesTabs.self] }
    set { self[BloomSearchReplacesTabs.self] = newValue }
  }

  /// The app's bottom toolbar's room over the page's foot, as drawn (folding, morphing and the keyboard included): its island and its
  /// gap above the page's safe foot; 0 while it is hidden. Under `.docked` it never folds, so a reel's page above it never changes size.
  public var bloomBottomToolbarInset: Double {
    get { self[BottomToolbarInsetKey.self] }
    set { self[BottomToolbarInsetKey.self] = newValue }
  }

  /// The toolbar takes its room at the page's foot (`.tabs`, `.docked`, a field): the page already ends at its top edge, over the device's
  /// safe area, so the content's safe area (`.safeAreaPadding(.bottom, .content)`) adds nothing there: a reel's caption is never padded
  /// twice. False while it takes none (`.hidden`, a screen's own bar in the tabs' place): the content's foot is the device's.
  public var bloomBottomToolbarHoldsFoot: Bool {
    get { self[BottomToolbarHoldsFootKey.self] }
    set { self[BottomToolbarHoldsFootKey.self] = newValue }
  }
}

// ---- the geometry -------------------------------------------------------------------------------

/// The modes' numbers past the tab bar's (`BloomTabBarMetrics`), in points.
public enum BottomToolbarMetrics {
  /// Between the island and its companion.
  public static let gap = 8.0
  /// A field's island (search, the reply at rest) and the companion beside it (×, Send): 48.
  public static let fieldHeight = 48.0
  /// The reply's pill from the window's sides.
  public static let replySide = 8.0
  /// The reply's pill over the gesture area (the home indicator's room), at rest.
  public static let replyLift = 22.0
  /// A focused field over the keyboard.
  public static let keyboardGap = 12.0
  /// The tabs' foot above the window's foot where there is no home indicator.
  public static let minimumBottom = 16.0
  /// The reader's avatar at the reply's start, and its inset from the pill's start.
  public static let avatar = 24.0
  public static let avatarInset = 12.0
  /// The words' inset from the pill's start once the avatar has gone (focused, or with words).
  public static let fieldInset = 16.0
  /// The reply's corners once it is more than one line (one line is a capsule of 48).
  public static let replyCorner = 24.0
  /// The reply grows upward to 4 lines (about 92 high), 10 above and below its words.
  public static let replyLines = 4
  public static let replyPadding = 10.0
  public static let replyFont = 15.0
  /// The FAB, folded, is 0.85 of its size.
  public static let foldedActionScale = 0.85
  /// The bar's motion: 250 ms on cubic-bezier(0.2, 0.8, 0.2, 1).
  public static let motion = Animation.timingCurve(0.2, 0.8, 0.2, 1, duration: 0.25)
  /// The content's crossfade between two modes: out over 120 ms, in over 180 ms after 70.
  public static let contentOut = 0.12
  public static let contentIn = 0.18
  public static let contentInDelay = 0.07
}

/// The one button beside the island.
public enum BottomToolbarCompanion: Sendable, Equatable {
  case none
  /// The app's search beside the tabs (`.onSearch`), as tall as the island, folding with it.
  case search
  /// The app's FAB beside the tabs (`.action`), which folds away (shrinking to 0.85 and fading, its room and the gap given back).
  case action
  /// Search's close (×): the island goes back to the tabs.
  case close
  /// The reply's Send: a 48 circle with an up arrow, while there are words.
  case send
}

/// What the toolbar is laid out from: the mode in front, the window, the keyboard, the field, the fold.
public struct BottomToolbarScene: Equatable, Sendable {
  /// The mode the toolbar is in (`.hidden` included).
  public var kind: BottomToolbarKind = .tabs
  /// The mode whose content the island draws: `kind`, or while hidden the last one shown (the island slides away as it was).
  public var shown: BottomToolbarKind = .tabs
  /// The window's width.
  public var width = 390.0
  /// The home indicator's room at the window's foot.
  public var homeIndicator = 0.0
  /// The keyboard's top above the window's foot (0 while it is down).
  public var keyboard = 0.0
  /// The field (search, the reply) has the focus.
  public var focused = false
  /// The field has words.
  public var hasWords = false
  public var tabCount = 0
  /// The composer's measured height, including extra lines, independent of the tab rail's fold.
  public var replyHeight = BottomToolbarMetrics.fieldHeight
  public var bare = false
  /// The fold: 0 open, 1 folded.
  public var minimized = 0.0
  /// The button beside the tabs: `.search`, `.action` or `.none`.
  public var tabsCompanion: BottomToolbarCompanion = .none
  /// The FAB's own width.
  public var actionWidth = 0.0
  /// The height of the accessory over the island (the view the app shows from anywhere: `BottomAccessory`), 0 without one.
  public var accessoryHeight = 0.0
  /// Keep the navigation row and its companion mounted while composing. Without destinations
  /// (for example in a panel) the reply takes the island itself.
  var replyAboveTabs: Bool { shown == .reply && tabCount > 0 }
  var islandKind: BottomToolbarKind { replyAboveTabs || shown == .hidden ? .tabs : shown }

  var composer: Self? {
    guard replyAboveTabs else { return nil }
    var row = self
    row.tabCount = 0
    return row
  }

  public init() {}
}

/// Where everything of the toolbar is, in points.
public struct BottomToolbarLayout: Equatable, Sendable {
  public var islandWidth: Double
  /// The island's height (the reply's at one line: it grows upward from its content).
  public var islandHeight: Double
  public var corner: Double
  /// The row's inset from the window's sides.
  public var side: Double
  public var companion: BottomToolbarCompanion
  /// The companion's side (its width for the FAB), and how much of it is there (1, or the FAB folding away).
  public var companionSide: Double
  public var companionPresence: Double
  /// The island's foot above the window's foot.
  public var bottom: Double
  /// How far the toolbar has slid down, and its opacity (`.hidden`: gone below the window's foot, faded).
  public var drop: Double
  public var opacity: Double
  /// The toolbar's room over the page's foot (`\.bloomBottomToolbarInset`): the island and its gap above the page's safe foot; and what
  /// the page is padded by (none while it is hidden).
  public var inset: Double
  public var pageInset: Double
  /// The page stays as it is while the keyboard rises (a focused reply floats over it).
  public var pageIgnoresKeyboard: Bool
  /// The blur band behind the toolbar, and its height from the window's foot.
  public var band: Bool
  public var bandHeight: Double
}

public enum BottomToolbarGeometry {
  /// The mode the toolbar takes for the screen in front: what it declares, else the tabs (a pushed screen's too: a post's detail keeps
  /// them, a full-screen route declares `.hidden`); a presentation over the app hides it, a screen's own bar takes the tabs' place (unless it
  /// keeps them), search closed by its × is the tabs again, and the tabs with no tab are no toolbar.
  public static func kind(for request: BloomBottomToolbarRequest, hasTabs: Bool, searchClosed: Bool = false) -> BottomToolbarKind {
    if request.covered { return .hidden }
    var kind = request.mode?.kind ?? .tabs
    if kind == .search && searchClosed { kind = .tabs }
    let tabs = kind == .tabs || kind == .docked
    if tabs && request.ownBar && !request.keepsTabs { return .hidden }
    if tabs && !hasTabs { return .hidden }
    return kind
  }

  /// Search's close (×): the screen's own (`.onClose`), which decides what comes next (false: Bloom sets nothing aside); else the words
  /// cleared through `onText("")` and true: the search set aside, the tabs again until the screen asks for search again.
  @MainActor public static func closeSearch(_ mode: BottomToolbarMode?) -> Bool {
    if let close = mode?.close {
      close()
      return false
    }
    mode?.onText?("")
    return true
  }

  /// The content's safe area at the foot (`.safeAreaPadding(.bottom, .content)`): nothing while the toolbar holds the page's foot (the page
  /// already ends at its top edge), else the device's; the device's alone for `.safeAreaPadding(.bottom)`.
  public static func contentFoot(device: Double, content: Bool, toolbarHoldsFoot: Bool) -> Double {
    content && toolbarHoldsFoot ? 0 : device
  }

  /// The fold the island draws: the page's in `.tabs` alone; `.docked` stays open while its screen is in front, so the page is the room
  /// above the resting bar and a scroll never changes its size.
  public static func minimized(_ s: BottomToolbarScene) -> Double { s.kind == .docked ? 0 : s.minimized }

  public static func layout(_ given: BottomToolbarScene) -> BottomToolbarLayout {
    typealias T = BloomTabBarMetrics
    typealias M = BottomToolbarMetrics
    var s = given
    s.minimized = minimized(given)
    let shown = s.islandKind
    let tabs = shown == .tabs || shown == .docked
    let hidden = s.kind == .hidden
    let keyboardUp = s.keyboard > s.homeIndicator + 1
    let folded = T.islandHeight(minimized: s.minimized, bare: s.bare)
    let islandHeight = tabs ? folded : M.fieldHeight
    let corner = shown == .reply ? M.replyCorner : islandHeight / 2
    let side = shown == .reply ? M.replySide : T.margin

    let companion: BottomToolbarCompanion = switch shown {
    case .tabs, .docked, .hidden: s.tabsCompanion
    case .search: .close
    case .reply: s.hasWords ? .send : .none
    }
    let companionSide: Double = switch companion {
    case .none: 0
    case .search: folded
    case .action: s.actionWidth
    case .close, .send: M.fieldHeight
    }
    let companionPresence: Double = switch companion {
    case .none: 0
    case .action: 1 - s.minimized
    default: 1
    }
    let available = max(0, s.width - 2 * side - (companionSide + M.gap) * companionPresence)
    let islandWidth = tabs
      ? T.islandWidth(available: available, count: s.tabCount, minimized: s.minimized, bare: s.bare)
      : available

    // The island's foot: the tabs' at the home indicator (16 at least, the bare bar 6 more), the reply's 22 above it, a focused field's
    // 12 above the keyboard.
    let rest: Double = switch shown {
    case .reply: s.homeIndicator + M.replyLift
    default: max(s.homeIndicator, M.minimumBottom) + (tabs && s.bare ? T.bareBottomGap : 0)
    }
    let lifted = keyboardUp && s.focused && (!tabs || s.replyAboveTabs)
    let bottom = lifted ? s.keyboard + M.keyboardGap : rest

    // The room over the page's foot: the page's safe foot is the keyboard's top while it is up, but a reply's page ignores the keyboard
    // and keeps the room the pill has at rest (the pill floats over it, the page does not reflow).
    let pageIgnoresKeyboard = s.kind == .reply
    let foot = keyboardUp && !pageIgnoresKeyboard ? s.keyboard : s.homeIndicator
    let gap = Double(BottomBarMetrics.accessoryGap)
    let extra = (s.replyAboveTabs ? max(M.fieldHeight, s.replyHeight) + gap : 0)
      + (s.accessoryHeight > 0 ? s.accessoryHeight + gap : 0)
    let height = islandHeight + extra
    let top = (s.shown == .reply ? rest : bottom) + height
    let inset = hidden ? 0 : max(0, top - foot)
    let pageInset = hidden ? 0 : inset
    let band = !hidden && !(shown == .reply && s.focused)

    return BottomToolbarLayout(
      islandWidth: islandWidth, islandHeight: islandHeight, corner: corner, side: side, companion: companion,
      companionSide: companionSide, companionPresence: companionPresence, bottom: bottom,
      drop: hidden ? bottom + height : 0, opacity: hidden ? 0 : 1,
      inset: inset, pageInset: pageInset, pageIgnoresKeyboard: pageIgnoresKeyboard,
      band: band, bandHeight: bottom + height + T.blurBleed)
  }
}

// ---- the toolbar --------------------------------------------------------------------------------

/// The app's search beside the tabs: its press and its name.
struct BottomToolbarSearch {
  let action: @MainActor () -> Void
  let label: String
}

/// The toolbar's row: the island in its mode and the companion beside it.
struct BottomToolbarRow: View {
  let layout: BottomToolbarLayout
  let scene: BottomToolbarScene
  /// The screen's mode as drawn now (its words and handlers read live).
  let mode: BottomToolbarMode?
  let items: [BloomTabItem]
  @Binding var selection: Int
  let appearance: Tokens.BottomBarStyle
  let search: BottomToolbarSearch?
  let action: AnyView?
  @Binding var focused: Bool
  @Binding var actionWidth: Double
  let closeSearch: @MainActor () -> Void

  @Namespace private var morph
  @FocusState private var fieldFocus: Bool
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  private typealias M = BottomToolbarMetrics
  private var shown: BottomToolbarKind { scene.islandKind }
  private var tabs: Bool { shown == .tabs || shown == .docked }
  private var islandShape: RoundedRectangle { RoundedRectangle(cornerRadius: CGFloat(layout.corner), style: .continuous) }

  var body: some View {
    BottomToolbarGlass {
      SwiftUI.HStack(alignment: .center, spacing: 0) {
        island
        companion
      }
    }
    .onAppear { if shown == .search { fieldFocus = true } }
    .onChange(of: shown) { _, now in
      if now == .search { fieldFocus = true } else if now != .reply { fieldFocus = false }
    }
    .onChange(of: fieldFocus) { _, now in
      if focused != now { withAnimation(reduceMotion ? nil : M.motion) { focused = now } }
    }
    .onChange(of: focused) { _, now in if fieldFocus != now { fieldFocus = now } }
  }

  // ---- the island

  private var island: some View {
    SwiftUI.ZStack {
      switch shown {
      case .search: searchField.transition(crossfade)
      case .reply: replyField.transition(crossfade)
      case .tabs, .docked, .hidden: tabRail.transition(crossfade)
      }
    }
    .frame(width: CGFloat(layout.islandWidth), height: shown == .reply ? nil : CGFloat(layout.islandHeight))
    .frame(minHeight: shown == .reply ? CGFloat(layout.islandHeight) : nil)
    .bloomMaterial(islandMaterial, in: islandShape)
    .contentShape(islandShape)
    .bloomToolbarMorph("island", in: morph)
  }

  private var islandMaterial: BloomMaterial {
    if tabs && appearance == .bare { return .flat }
    return .glass(.regular, tint: .card, opacity: MaterialTokens.floatingTint, interactive: tabs)
  }

  /// The modes' content in one cell: out over 120 ms, in over 180 ms after 70 (at once under Reduce Motion).
  private var crossfade: AnyTransition {
    if reduceMotion { return .identity }
    return .asymmetric(
      insertion: .opacity.animation(.easeOut(duration: M.contentIn).delay(M.contentInDelay)),
      removal: .opacity.animation(.easeIn(duration: M.contentOut)))
  }

  @ViewBuilder private var tabRail: some View {
    if !items.isEmpty {
      BloomTabBar(items, selection: $selection, minimized: scene.minimized, appearance: appearance,
                  width: layout.islandWidth, height: layout.islandHeight)
    }
  }

  private var words: Binding<String> {
    let current = mode?.text ?? ""
    let onText = mode?.onText
    return Binding(get: { current }, set: { value in onText?(value) })
  }

  private var searchField: some View {
    SwiftUI.HStack(spacing: 8) {
      Icon(.search).bloomForeground(BloomColor(.muted))
      SwiftUI.TextField("", text: words, prompt: SwiftUI.Text(verbatim: mode?.prompt ?? ""))
        .textFieldStyle(.plain)
        .font(.system(size: CGFloat(M.replyFont)))
        .submitLabel(.search)
        .onSubmit { if let mode { mode.submit?(mode.text) } }
        .focused($fieldFocus)
        .accessibilityLabel(SwiftUI.Text(verbatim: mode?.prompt ?? String.common(.search)))
    }
    .padding(.horizontal, CGFloat(M.fieldInset))
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
  }

  private var replyField: some View {
    let state = BottomToolbarReplyState(focused: fieldFocus, words: mode?.text ?? "", hasPicture: mode?.picture != nil,
      actions: mode?.actions.count ?? 0, expands: mode?.expand != nil)
    return SwiftUI.HStack(alignment: .center, spacing: 8) {
      if state.showsAvatar, let picture = mode?.picture {
        DestinationPicture(picture: picture, side: M.avatar).transition(.opacity)
      }
      SwiftUI.TextField("", text: words, prompt: SwiftUI.Text(verbatim: mode?.prompt ?? ""), axis: .vertical)
        .textFieldStyle(.plain)
        .font(.system(size: CGFloat(M.replyFont)))
        .lineLimit(1...M.replyLines)
        .focused($fieldFocus)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityLabel(SwiftUI.Text(verbatim: mode?.prompt ?? ""))
      if state.showsActions, let actions = mode?.actions {
        ForEach(Array(actions.enumerated()), id: \.offset) { _, action in
          Button(Icon(BloomGlyphName.named(action.icon))).iconOnly().style(.plain).size(.compact)
            .bloomLabel(action.label).bloomOnPress(action.press)
            .transition(.opacity)
        }
      }
      if let expand = mode?.expand {
        let text = mode?.text ?? ""
        Button(Icon(.arrowRightUp)).iconOnly().style(.plain).size(.compact)
          .bloomLabel(String.common(.expand)).bloomOnPress { expand(text) }
      }
    }
    .padding(.leading, CGFloat(state.showsAvatar ? M.avatarInset : M.fieldInset))
    .padding(.trailing, 8)
    .padding(.vertical, CGFloat(M.replyPadding))
    .frame(maxWidth: .infinity, minHeight: CGFloat(M.fieldHeight))
    .contentShape(Rectangle())
    .onTapGesture { fieldFocus = true }
  }

  // ---- the companion

  @ViewBuilder private var companion: some View {
    let gap = CGFloat(M.gap * layout.companionPresence)
    switch layout.companion {
    case .none:
      EmptyView()
    case .search:
      if let search {
        glyphButton(.search, side: layout.companionSide, label: search.label, action: search.action)
          .padding(.leading, gap)
          .transition(companionTransition)
          .bloomToolbarMorph("companion", in: morph)
      }
    case .action:
      if let action {
        let presence = layout.companionPresence
        action.fixedSize()
          .onGeometryChange(for: Double.self) { Double($0.size.width) } action: { actionWidth = $0 }
          .scaleEffect(CGFloat(M.foldedActionScale + (1 - M.foldedActionScale) * presence))
          .opacity(presence)
          .frame(width: CGFloat(layout.companionSide * presence))
          .allowsHitTesting(presence > 0.5)
          .accessibilityHidden(presence < 0.5)
          .padding(.leading, gap)
          .transition(companionTransition)
          .bloomToolbarMorph("companion", in: morph)
      }
    case .close:
      glyphButton(.close, side: layout.companionSide, label: String.common(.close), action: closeSearch)
        .padding(.leading, gap)
        .transition(companionTransition)
        .bloomToolbarMorph("companion", in: morph)
    case .send:
      sendButton
        .padding(.leading, gap)
        .transition(companionTransition)
        .bloomToolbarMorph("companion", in: morph)
    }
  }

  private var companionTransition: AnyTransition {
    reduceMotion ? .identity : .scale(scale: M.foldedActionScale).combined(with: .opacity)
  }

  /// A glyph on the one Button, round, on the toolbar's glass in the neutral tone (search, ×).
  private func glyphButton(_ glyph: Glyph, side: Double, label: String, action: @escaping @MainActor () -> Void) -> some View {
    Button(Icon(glyph)).iconOnly().shape(.circle).style(.glass).tint(.neutral)
      .bloomFrame(width: side, height: side)
      .bloomLabel(label)
      .bloomOnPress(action)
  }

  /// Send: the one Button, a 48 circle in the accent with an up arrow; it waits while a send is under way.
  private var sendButton: some View {
    let text = mode?.text ?? ""
    let submit = mode?.submit
    return Button(Icon(.arrowUp)).iconOnly().shape(.circle).style(.solid)
      .bloomFrame(width: M.fieldHeight, height: M.fieldHeight)
      .loading(mode?.busy ?? false)
      .bloomLabel(String.common(.send))
      .bloomOnPress { submit?(text) }
  }
}

/// What the reply's pill shows (§10): at rest the reader's avatar, the placeholder and the actions; focused the avatar goes and the words
/// start at the inner edge; with words the actions go, Expand stays and Send comes beside the pill.
public struct BottomToolbarReplyState: Equatable, Sendable {
  public let focused: Bool
  public let hasWords: Bool
  public let hasPicture: Bool
  public let actions: Int
  public let expands: Bool

  public init(focused: Bool, words: String, hasPicture: Bool, actions: Int, expands: Bool) {
    self.focused = focused
    self.hasWords = Self.hasWords(words)
    self.hasPicture = hasPicture
    self.actions = actions
    self.expands = expands
  }

  /// Words that are more than spaces.
  public static func hasWords(_ text: String) -> Bool { !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }

  public var showsAvatar: Bool { hasPicture && !focused && !hasWords }
  public var showsActions: Bool { actions > 0 && !hasWords }
  public var showsExpand: Bool { expands }
  public var showsSend: Bool { hasWords }
}

/// A person's picture in a destination's place (`DestinationAvatar`): its picture, else the initial of the name, a skeleton disc while it
/// is read.
struct DestinationPicture: View {
  let picture: DestinationAvatar
  let side: Double

  var body: some View {
    if picture.loading {
      Circle().fill(SwiftUI.Color.clear).bloomMaterial(.solid(.muted), in: Circle())
        .frame(width: CGFloat(side), height: CGFloat(side))
    } else {
      Avatar(picture.url, picture.name).size(side)
    }
  }
}

/// iOS 26: the island and its companion are one glass container, so the system morphs the glass between them; before, they are laid
/// out as they are and matched geometry moves them.
private struct BottomToolbarGlass<Content: View>: View {
  @ViewBuilder let content: Content
  var body: some View {
    if #available(iOS 26.0, macOS 26.0, *) {
      GlassEffectContainer(spacing: CGFloat(BottomToolbarMetrics.gap)) { content }
    } else {
      content
    }
  }
}

extension View {
  /// The toolbar's glass identity: the system's glass morph on iOS 26 (`glassEffectID`), matched geometry before.
  @ViewBuilder func bloomToolbarMorph(_ id: String, in namespace: Namespace.ID) -> some View {
    if #available(iOS 26.0, macOS 26.0, *) {
      glassEffectID(id, in: namespace)
    } else {
      matchedGeometryEffect(id: id, in: namespace)
    }
  }
}

// ---- the stack's toolbar ------------------------------------------------------------------------

/// The stack's one bottom toolbar over its pages: it reads the screen in front's request, morphs the island to it, pads the pages by
/// its live room (none while hidden; docked it never folds) and publishes it (`\.bloomBottomToolbarInset`), folds as the page scrolls, and rides the
/// keyboard in a focused field mode.
struct BottomToolbarHost<Pages: View>: View {
  let items: [BloomTabItem]
  @Binding var selection: Int
  let action: AnyView?
  let pages: Pages

  @State private var request = BloomBottomToolbarRequest()
  @State private var minimizer = BloomTabBarMinimizer()
  @State private var minimized = 0.0
  @State private var focused = false
  @State private var searchClosed = false
  @State private var lastShown: BottomToolbarKind = .tabs
  @State private var actionWidth = 0.0
  @State private var replyHeight = BottomToolbarMetrics.fieldHeight
  @State private var accessoryHeight = 0.0
  @State private var keyboard = BloomKeyboardFrame()
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  /// `.tabBarStyle(.bare)`: no capsule and no labels, a plate on the tab in front.
  @Environment(\.bloomBottomBarStyle) private var barStyle
  @Environment(\.bloomPalette) private var palette

  private var kind: BottomToolbarKind {
    BottomToolbarGeometry.kind(for: request, hasTabs: !items.isEmpty, searchClosed: searchClosed)
  }

  private func scene(width: Double, safeBottom: Double) -> BottomToolbarScene {
    var scene = BottomToolbarScene()
    scene.kind = kind
    scene.shown = kind == .hidden ? lastShown : kind
    scene.width = width
    // The probe's numbers once it has read the window; before (the first frame) the keyboard is down and the safe foot is the home
    // indicator's.
    scene.homeIndicator = keyboard.read ? keyboard.homeIndicator : safeBottom
    // The safe area can already include the software keyboard when UIKit still reports
    // an empty layout guide. Use the occupied height once, regardless of which updates first.
    scene.keyboard = max(keyboard.read ? keyboard.top : 0, safeBottom)
    scene.focused = focused
    scene.hasWords = BottomToolbarReplyState.hasWords(request.mode?.text ?? "")
    scene.tabCount = items.count
    scene.replyHeight = replyHeight
    scene.bare = barStyle == .bare
    scene.minimized = minimized
    scene.minimized = BottomToolbarGeometry.minimized(scene)
    scene.tabsCompanion = action != nil ? .action : .none
    scene.actionWidth = actionWidth
    scene.accessoryHeight = BloomShellAccessories.shared.front == nil ? 0 : accessoryHeight
    return scene
  }

  private var motion: Animation? { reduceMotion ? nil : BottomToolbarMetrics.motion }

  var body: some View {
    GeometryReader { proxy in
      let scene = scene(width: Double(proxy.size.width), safeBottom: Double(proxy.safeAreaInsets.bottom))
      let layout = BottomToolbarGeometry.layout(scene)
      pages
        .environment(\.bloomSearchReplacesTabs, kind == .search)
        .safeAreaPadding(.bottom, CGFloat(layout.pageInset))
        .environment(\.bloomBottomToolbarInset, layout.inset)
        .environment(\.bloomBottomToolbarHoldsFoot, layout.pageInset > 0)
        .ignoresSafeArea(layout.pageIgnoresKeyboard ? .keyboard : [], edges: .bottom)
        .onPreferenceChange(BloomBottomToolbarKey.self) { next in
          withAnimation(motion) {
            if next.mode?.kind != .search { searchClosed = false }
            if next.mode?.kind != request.mode?.kind {
              focused = false
              replyHeight = BottomToolbarMetrics.fieldHeight
            }
            request = next
          }
        }
        .onPreferenceChange(BloomScrollOffsetKey.self) { y in
          guard let target = minimizer.target(scrolledTo: y), target != minimized else { return }
          withAnimation(motion) { minimized = target }
        }
        .overlayPreferenceValue(BloomBottomToolbarKey.self) { live in
          let colors = live.palette ?? palette
          toolbar(mode: live.mode, scene: scene, layout: layout)
            .environment(\.bloomPalette, colors)
            .environment(\.colorScheme, colors.scheme)
        }
    }
    .background(BloomKeyboardProbe(frame: $keyboard, motion: motion))
    .onChange(of: kind) { _, now in if now != .hidden { lastShown = now } }
    // What a shell's own layers over the page (an `AppShell` corner) step aside for: a full-screen route in front, or a presentation.
    .onChange(of: request.covered || request.mode?.kind == .hidden, initial: true) { _, now in
      BloomFullScreenChannel.shared.asksNone = now
    }
    .onDisappear { BloomFullScreenChannel.shared.asksNone = false }
    .onChange(of: selection) { withAnimation(motion) { minimized = 0 } }
  }

  private func toolbar(mode: BottomToolbarMode?, scene: BottomToolbarScene, layout: BottomToolbarLayout) -> some View {
    SwiftUI.ZStack(alignment: .bottom) {
      BloomProgressiveBlur(edge: .bottom, height: layout.bandHeight)
        .opacity(layout.band ? 1 : 0)
        .allowsHitTesting(false)
      SwiftUI.VStack(spacing: BottomBarMetrics.accessoryGap) {
        // The view the app shows from anywhere (`BottomAccessory`, a call minimised), on its own glass capsule above the island.
        if let shell = BloomShellAccessories.shared.front {
          BottomAccessoryCapsule(view: shell)
            .onGeometryChange(for: Double.self) { Double($0.size.height) } action: { accessoryHeight = $0 }
        }
        if let composer = scene.composer {
          BottomToolbarRow(
            layout: BottomToolbarGeometry.layout(composer), scene: composer, mode: mode, items: [], selection: $selection,
            appearance: barStyle, search: nil, action: nil, focused: $focused, actionWidth: .constant(0), closeSearch: {})
            .onGeometryChange(for: Double.self) { Double($0.size.height) } action: { replyHeight = $0 }
            .transition(reduceMotion ? .identity : .opacity.combined(with: .scale(scale: 0.95, anchor: .bottom)))
        }
        BottomToolbarRow(
          layout: layout, scene: scene, mode: mode, items: items, selection: $selection, appearance: barStyle, search: nil,
          action: action, focused: scene.replyAboveTabs ? .constant(false) : $focused, actionWidth: $actionWidth,
          closeSearch: {
            withAnimation(motion) {
              focused = false
              if BottomToolbarGeometry.closeSearch(mode) { searchClosed = true }
            }
          })
      }
      .padding(.bottom, CGFloat(layout.bottom))
      // `.hidden`: both rows slide below the window's foot and fade, out of reach.
      .offset(y: CGFloat(layout.drop))
      .opacity(layout.opacity)
      .allowsHitTesting(scene.kind != .hidden)
      .accessibilityHidden(scene.kind == .hidden)
    }
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottom)
    .ignoresSafeArea()
  }
}

// ---- the accessory shown from anywhere ---------------------------------------------------------------

/// `BottomAccessory.show(id, view)` (BottomAccessory.bloom): the views the app's bottom toolbar keeps above its island on every screen,
/// written from anywhere (a call minimised: CallUI's `CallDock`). The stack's toolbar and a `BottomBar` the app draws itself draw the one
/// shown last, in place of the bar's own `.accessory`, in every mode but `.hidden`. Shown again under its id, a view is replaced in its
/// place; hidden, the one before it comes back. A view that reads it is drawn again when it changes.
@Observable
@MainActor public final class BloomShellAccessories {
  public static let shared = BloomShellAccessories()
  struct Entry {
    let id: String
    let view: AnyView
  }
  private(set) var shown: [Entry] = []
  init() {}

  /// The one a bar draws: shown last, or none.
  public var front: AnyView? { shown.last?.view }

  func show(_ id: String, _ view: AnyView) {
    if let at = shown.firstIndex(where: { $0.id == id }) {
      shown[at] = Entry(id: id, view: view)
    } else {
      shown.append(Entry(id: id, view: view))
    }
  }

  func hide(_ id: String) { shown.removeAll { $0.id == id } }
}

/// The standard library's `BottomAccessory` (BottomAccessory.bloom) on iOS: the toolbar's channel.
public enum BottomAccessory {
  /// Shows `view` above the bottom toolbar's island under `id`, in front of any shown before it. Called on the main thread, as a
  /// view's actions and the app's tasks are (navigation's `push` is too).
  public static func show<V: View>(_ id: String, _ content: () -> V) {
    nonisolated(unsafe) let shown = AnyView(content())
    MainActor.assumeIsolated { BloomShellAccessories.shared.show(id, shown) }
  }

  /// Takes the view shown under `id` away; the one before it, or the bar's own `.accessory`, comes back.
  public static func hide(_ id: String) {
    MainActor.assumeIsolated { BloomShellAccessories.shared.hide(id) }
  }
}

/// An accessory on its own glass capsule over the island, the bar's width (the DOM's `.bl-bottom-accessory`).
struct BottomAccessoryCapsule: View {
  let view: AnyView
  var body: some View {
    SwiftUI.HStack(spacing: 0) { view }
      .padding(.horizontal, 8)
      .padding(.vertical, 4)
      .frame(maxWidth: BottomBarMetrics.accessoryMaxWidth, minHeight: BottomBarMetrics.accessoryHeight)
      .bloomGlass()
      .padding(.horizontal, CGFloat(BloomTabBarMetrics.margin))
  }
}

// ---- a shell's own layers ---------------------------------------------------------------------------

/// Whether the screen in front of the app asks for no bottom toolbar (it declares `.hidden`: a full-screen route) or a full-screen
/// presentation is up: what a shell's own layers over the page step aside for (`.stepsAsideForFullScreen()`, an `AppShell` corner), as a
/// shell's footer does. The stack's toolbar host writes it; a view that reads it is drawn again when it changes.
@Observable
@MainActor public final class BloomFullScreenChannel {
  public static let shared = BloomFullScreenChannel()
  public internal(set) var asksNone = false
  init() {}
}

private struct StepsAsideForFullScreen: ViewModifier {
  func body(content: Content) -> some View {
    if BloomFullScreenChannel.shared.asksNone { SwiftUI.EmptyView() } else { content }
  }
}

extension View {
  /// `.stepsAsideForFullScreen()`: a shell's own layer over the page (an `AppShell` corner) steps aside with the app's bottom toolbar while
  /// the screen in front declares `.hidden` or a full-screen presentation is up: out of sight, of reach and of the layout.
  public func bloomStepsAsideForFullScreen() -> some View { modifier(StepsAsideForFullScreen()) }
}

// ---- the keyboard ---------------------------------------------------------------------------------

/// The keyboard as the window has it: its top above the window's foot (the home indicator's room while it is down) and the home
/// indicator's room. `read` once the window has told it.
struct BloomKeyboardFrame: Equatable {
  var top = 0.0
  var homeIndicator = 0.0
  var read = false
  /// The keyboard covers more than the home indicator.
  var up: Bool { read && top > homeIndicator + 1 }
}

#if canImport(UIKit)
import UIKit

/// Reads the keyboard from the window's keyboard layout guide (the window keeps its extent while SwiftUI shrinks its content for it).
struct BloomKeyboardProbe: UIViewRepresentable {
  @Binding var frame: BloomKeyboardFrame
  /// The keyboard moves the toolbar on the bar's motion.
  let motion: Animation?
  func makeUIView(context: Context) -> UIView {
    let view = GuideProbe()
    let frame = $frame
    let motion = motion
    view.changed = { now in withAnimation(motion) { frame.wrappedValue = now } }
    return view
  }
  func updateUIView(_ view: UIView, context: Context) {}

  private final class GuideProbe: UIView {
    var changed: ((BloomKeyboardFrame) -> Void)?
    private let marker = KeyboardMarker()
    private var anchors: [NSLayoutConstraint] = []
    override func didMoveToWindow() {
      super.didMoveToWindow()
      NSLayoutConstraint.deactivate(anchors)
      anchors = []
      marker.removeFromSuperview()
      guard let window else { return }
      marker.translatesAutoresizingMaskIntoConstraints = false
      marker.isUserInteractionEnabled = false
      marker.isAccessibilityElement = false
      marker.changed = { [weak self] frame in self?.changed?(frame) }
      addSubview(marker)
      anchors = [
        marker.leadingAnchor.constraint(equalTo: leadingAnchor),
        marker.widthAnchor.constraint(equalToConstant: 1),
        marker.topAnchor.constraint(equalTo: window.keyboardLayoutGuide.topAnchor),
        marker.bottomAnchor.constraint(equalTo: window.bottomAnchor),
      ]
      NSLayoutConstraint.activate(anchors)
    }
  }

  private final class KeyboardMarker: UIView {
    var changed: ((BloomKeyboardFrame) -> Void)?
    private var last: BloomKeyboardFrame?
    override func layoutSubviews() {
      super.layoutSubviews()
      guard let window else { return }
      let now = BloomKeyboardFrame(top: Double(bounds.height), homeIndicator: Double(window.safeAreaInsets.bottom), read: true)
      guard last != now else { return }
      last = now
      Task { @MainActor [weak self] in
        if let self, self.last == now, self.window != nil { self.changed?(now) }
      }
    }
  }
}
#else
/// No software keyboard here.
struct BloomKeyboardProbe: View {
  @Binding var frame: BloomKeyboardFrame
  let motion: Animation?
  var body: some View { SwiftUI.Color.clear.allowsHitTesting(false) }
}
#endif
#endif
