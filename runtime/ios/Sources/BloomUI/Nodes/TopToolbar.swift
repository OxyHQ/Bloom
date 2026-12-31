// A .bloom Top toolbar configures the system navigation bar of its destination. UIKit keeps
// ownership of back gestures, grouping and the toolbar's hit targets.
#if canImport(SwiftUI)
import SwiftUI
import Bloom

public struct TopToolbar {
  let title: String
  private(set) var presentationStyle = Tokens.TopToolbarPresentation.floating
  private(set) var edge = Tokens.ScrollEdge.auto
  private(set) var titleDisplay = Tokens.TitleDisplay.inline
  private(set) var leading: [AnyView] = []
  private(set) var trailing: [AnyView] = []
  private(set) var searchField: Search?
  private(set) var accessoryRow: AnyView?
  @MainActor public func accessory<V: View>(@ViewBuilder _ row: () -> V) -> Self {
    var copy = self
    copy.accessoryRow = AnyView(row())
    return copy
  }
  /// `.frame(maxWidth:)`: the column's width. The system navigation bar owns its width, so it is kept and not applied.
  private(set) var maxWidth: Double?
  // The title's look (Chrome.kt's `TopToolbar` and `ToolbarIdentity`): drawn in the bar's principal slot when it is more than the
  // system's plain title (a visual, a subtitle, a capsule, a press, or a title that comes with the scroll).
  private(set) var weight: Tokens.Weight?
  private(set) var align = Tokens.TitleAlign.start
  private(set) var reveal = Tokens.TitleReveal.auto
  private(set) var layout = Tokens.TitleLayout.inline
  private(set) var appearance = Tokens.TitleAppearance.plain
  private(set) var visual: AnyView?
  private(set) var subtitleText: String?
  private(set) var titleActionLabel: String?
  private(set) var titleActionRun: (@MainActor () -> Void)?
  // Back: a screen's own (`.onBack`), its accessible name, or none (`.navigationBarBackButtonHidden()`).
  private(set) var backAction: (@MainActor () -> Void)?
  private(set) var backText = "Back"
  private(set) var backHidden = false
  /// `.tone(.onImage)`: the reading gradient steps aside for a video covering the toolbar's foot.
  private(set) var toolbarTone = Tokens.TopToolbarTone.default
  /// `.inPage()`: a panel can own its controls independently of its siblings.
  private(set) var inPageFlag = false

  func usesPanelBar(inRow: Bool, regular: Bool) -> Bool {
    // A compact screen with an implicit back item needs the navigation
    // controller. A screen providing its own navigation can measure the full
    // height of its in-page title, including a stacked contact portrait.
    inRow && inPageFlag && titleDisplay == .inline && (regular || backHidden || backAction != nil)
  }
  private(set) var extendIntoSafeArea: Bool?

  /// The system positions controls below the status bar. Only the reading
  /// gradient can extend behind it. A panel can opt out of that extension.
  public func safeArea(_ value: Bool? = nil) -> Self {
    var copy = self
    copy.extendIntoSafeArea = value
    return copy
  }

  public init(_ title: String = "") { self.title = title }

  /// `TopToolbar(HStack { name; marks })`: a title the app draws itself, in the bar's principal slot.
  @MainActor public init<Title: View>(_ title: Title) {
    self.title = ""
    self.visual = AnyView(title)
  }

  public func presentation(_ style: Tokens.TopToolbarPresentation) -> Self {
    var copy = self; copy.presentationStyle = style; return copy
  }

  public func bloomTitleDisplay(_ display: Tokens.TitleDisplay) -> Self {
    var copy = self; copy.titleDisplay = display; return copy
  }

  public func bloomScrollEdge(_ edge: Tokens.ScrollEdge) -> Self {
    var copy = self; copy.edge = edge; return copy
  }

  public func bloomFrame(minWidth: Double? = nil, maxWidth: Double? = nil, minHeight: Double? = nil, maxHeight: Double? = nil) -> Self {
    var copy = self; copy.maxWidth = maxWidth; return copy
  }

  public func search(_ field: Search) -> Self {
    var copy = self; copy.searchField = field; return copy
  }

  @MainActor public func bloomToolbarLeading<each Item: View>(_ items: repeat each Item) -> Self {
    var copy = self
    repeat copy.leading.append(AnyView(each items))
    return copy
  }

  /// `.toolbarLeading { … }` as a builder (its controls chosen by `if`s): what it draws, at the leading end.
  @MainActor public func bloomToolbarLeading<Items: View>(@ViewBuilder _ items: () -> Items) -> Self {
    var copy = self
    copy.leading.append(AnyView(items()))
    return copy
  }

  /// `.titleAlign(.center)`: the title in the middle of the bar (the system's inline title already is; a title drawn in the
  /// principal slot is centred there).
  public func titleWeight(_ value: Tokens.Weight) -> Self { var copy = self; copy.weight = value; return copy }
  public func titleAlign(_ value: Tokens.TitleAlign) -> Self { var copy = self; copy.align = value; return copy }

  /// `.titleReveal(.onScroll)`: the title comes in over the first 20 points of scroll (`.onDock`: the same); `.always` and
  /// `.auto` show it from the start.
  public func titleReveal(_ value: Tokens.TitleReveal) -> Self { var copy = self; copy.reveal = value; return copy }

  /// `.titleLayout(.stacked)`: the title's visual above its label (`inline`: beside it).
  public func titleLayout(_ value: Tokens.TitleLayout) -> Self { var copy = self; copy.layout = value; return copy }

  /// `.titleAppearance(.capsule)`: the label in a glass capsule.
  public func titleAppearance(_ value: Tokens.TitleAppearance) -> Self { var copy = self; copy.appearance = value; return copy }

  /// `.titleVisual { Avatar(…) }`: a view beside (or above) the title.
  @MainActor public func titleVisual<V: View>(_ view: V) -> Self { var copy = self; copy.visual = AnyView(view); return copy }
  @MainActor public func titleVisual<V: View>(@ViewBuilder _ view: () -> V) -> Self { titleVisual(view()) }

  /// `.subtitle("Online")`: the line under the title (a status, a handle); `nil` removes it.
  public func bloomSubtitle(_ text: String?) -> Self { var copy = self; copy.subtitleText = text; return copy }

  /// `.titleAction("Details") { … }`: the title is a press, named `label` for VoiceOver; no label (`none`), no press.
  public func titleAction(_ label: String?, _ action: @escaping @MainActor () -> Void) -> Self {
    guard let label else { return self }
    var copy = self; copy.titleActionLabel = label; copy.titleActionRun = action; return copy
  }

  /// `.onBack { … }`: the screen's own back (a leading back button in place of the system's); `nil` keeps the system's.
  public func bloomOnBack(_ action: (() -> Void)?) -> Self {
    var copy = self
    if let action {
      nonisolated(unsafe) let run = action
      copy.backAction = { @MainActor in run() }
    } else {
      copy.backAction = nil
    }
    return copy
  }

  /// `.backLabel("Back")`: the back button's accessible name.
  public func bloomBackLabel(_ text: String) -> Self { var copy = self; copy.backText = text; return copy }

  /// `.navigationBarBackButtonHidden()`: no back button.
  public func bloomNavigationBarBackButtonHidden(_ hidden: Bool = true) -> Self { var copy = self; copy.backHidden = hidden; return copy }

  public func tone(_ value: Tokens.TopToolbarTone) -> Self { var copy = self; copy.toolbarTone = value; return copy }

  public func inPage(_ value: Bool = true) -> Self { var copy = self; copy.inPageFlag = value; return copy }

  /// Whether the title is drawn by the runtime (the principal slot) rather than as the system's plain title.
  var drawsIdentity: Bool {
    // A weight or reveal alone cannot occupy the space between buttons
    // while a cover supplies the title. Keep the spacer until text arrives.
    guard !title.isEmpty || visual != nil || subtitleText != nil else { return false }
    return weight != nil || visual != nil || subtitleText != nil || appearance == .capsule || titleActionRun != nil || reveal == .onScroll || reveal == .onDock
  }

  @MainActor public func bloomToolbar<each Item: View>(_ items: repeat each Item) -> Self {
    var copy = self
    repeat copy.trailing.append(AnyView(each items))
    return copy
  }

  /// `.toolbar { … }` as a builder (its controls chosen by `if`s): what it draws, at the trailing end.
  @MainActor public func bloomToolbar<Items: View>(@ViewBuilder _ items: () -> Items) -> Self {
    var copy = self
    copy.trailing.append(AnyView(items()))
    return copy
  }
}

// Use the proposed width, never the rendered group: the number of commands the
// group shows depends on this value and must not feed back into its measurement.
struct ToolbarRoomReporter: ViewModifier {
  @Environment(\.bloomInSystemToolbar) private var inToolbar
  let report: @MainActor (Double?) -> Void

  func body(content: Content) -> some View {
    if inToolbar {
      ToolbarRoomLayout(report: report) { content }
    } else {
      content.onAppear { report(nil) }
    }
  }
}

private struct ToolbarRoomLayout: Layout {
  let report: @MainActor (Double?) -> Void
  struct Cache { var sent = false; var last: CGFloat? }
  func makeCache(subviews: Subviews) -> Cache { Cache() }

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout Cache) -> CGSize {
    subviews.first?.sizeThatFits(proposal) ?? .zero
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout Cache) {
    subviews.first?.place(at: bounds.origin, anchor: .topLeading, proposal: proposal)
    let room = proposal.width.flatMap { $0.isFinite ? $0 : nil }
    if !cache.sent || cache.last != room {
      cache.sent = true
      cache.last = room
      Task { @MainActor [report] in report(room.map { Double($0) }) }
    }
  }
}


struct BloomTopToolbarOverlay: PreferenceKey {
  static let defaultValue = false
  static func reduce(value: inout Bool, nextValue: () -> Bool) { value = value || nextValue() }
}

extension EnvironmentValues {
  @Entry var bloomPanelRow = false
}

private struct BloomPanelUnderlap: PreferenceKey {
  static let defaultValue = false
  static func reduce(value: inout Bool, nextValue: () -> Bool) { value = value || nextValue() }
}

/// Extend the row itself so a clipped card never cuts its artwork off at
/// the status bar. Only the innermost row consumes this preference.
struct BloomPanelBoundary: ViewModifier {
  @State private var underlap = false

  func body(content: Content) -> some View {
    content
      .environment(\.bloomPanelRow, true)
      .ignoresSafeArea(.container, edges: underlap ? .top : [])
      .onPreferenceChange(BloomPanelUnderlap.self) { underlap = $0 }
      .transformPreference(BloomPanelUnderlap.self) { $0 = false }
  }
}

private struct NavigationTopToolbar: ViewModifier {
  @Environment(\.safeAreaInsets) private var insets
  @Environment(\.bloomPanelRow) private var inRow
  @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
  let topToolbar: TopToolbar
  @Environment(\.bloomInsideNavigation) private var insideNavigation
  @Environment(\.bloomSheetDismiss) private var sheetDismiss
  @State private var searchOpen = false
  /// The scroll offset, clamped to the title's reveal (`revealDistance`).
  @State private var scrollY = 0.0
  /// How far a scroll takes to reveal the title.
  private static let revealDistance = 20.0
  /// The screen's top chrome stack (ADR 0020): its sticky rows and top content join it, and the bar's fill reads it.
  @State private var stack = BloomChromeStack()
  @State private var overlay = false
  @State private var foot = 0.0
  @State private var overVideo = false
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @Environment(\.bloomPalette) private var palette

  /// The toolbar as the stack reads it.
  private var stackToolbar: BloomStackToolbar {
    switch topToolbar.presentationStyle {
    case .bar, .navigation: .bar
    case .content: .content
    case .media: .none
    case .floating, .section: .floating
    }
  }

  private var stackEdge: BloomStackEdge {
    switch topToolbar.edge {
    case .auto: overlay || topToolbar.toolbarTone == .onImage ? .auto : .inset
    case .always: .always
    case .none: .none
    case .soft, .softToolbar: .soft
    }
  }

  private var leading: ToolbarItemPlacement {
    #if os(macOS)
    return .navigation
    #else
    return .navigationBarLeading
    #endif
  }

  private var trailing: ToolbarItemPlacement {
    #if os(macOS)
    return .primaryAction
    #else
    return .navigationBarTrailing
    #endif
  }

  @ViewBuilder func body(content: Content) -> some View {
    // A detached panel has no system bar. Its own navigation stack, when
    // provided, still owns the bar just like a full screen does.
    if let dismiss = sheetDismiss, !insideNavigation {
      SwiftUI.VStack(spacing: 0) {
        panelBar(dismiss: dismiss)
        content
      }
    } else if topToolbar.usesPanelBar(inRow: inRow, regular: Viewport.shared.regular) {
      // SwiftUI merges toolbar items from siblings in a single NavigationStack.
      // Give each pane its own inset and scroll edge, with no window-wide chrome.
      panelContent(content)
        .bloomBackGesture(ownBack: topToolbar.backAction)
        .preference(key: BloomPanelUnderlap.self, value: underlap)
        #if os(iOS)
        .toolbar(.hidden, for: .navigationBar)
        #endif
    } else {
      navigationContent(content)
    }
  }

  @ViewBuilder private func panelContent(_ content: Content) -> some View {
    if !overlay && topToolbar.edge == .soft {
      // A local scroll sits between measured controls. The edge belongs
      // to that viewport so it never dims a search field or the toolbar.
      SwiftUI.VStack(spacing: 0) {
        panelHeader.fixedSize(horizontal: false, vertical: true)
        measured(content).bloomInsetEdge(.top, enabled: !reduceTransparency)
      }
    } else {
      measured(content)
        .safeAreaInset(edge: .top, spacing: 0) { if !overlay { panelHeader } }
        .overlay(alignment: .top) { if overlay { panelHeader } }
    }
  }

  private var underlap: Bool {
    overlay && !Viewport.shared.regular && topToolbar.extendIntoSafeArea != false
  }

  private var panelHeader: some View {
    panelBar(dismiss: nil)
      .bloomWhen(topToolbar.toolbarTone == .onImage) { $0.bloomColorScope(scheme: .dark) }
      .padding(.top, underlap ? CGFloat(insets.top) : 0)
      .background {
        // Use this inset's height, not a global foot that includes the pane's
        // offset and could dim the first row of its scroll view.
        GeometryReader { proxy in
          BloomTopToolbarScrim.gradient(palette.color(BloomColor(.surfaceFill)),
            height: Double(proxy.size.height), edge: stack.state.edge, fill: stack.state.fill)
            .opacity(overVideo ? 0 : 1)
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
      }
  }

  private func panelBar(dismiss: (@MainActor () -> Void)?) -> some View {
    TopToolbarRow(topToolbar: topToolbar, dismiss: dismiss, searchOpen: $searchOpen, identity: identity)
  }

  private func measured(_ content: Content) -> some View {
    content
      .environment(\.bloomChromeStack, stack)
      .transformPreference(BloomBottomToolbarKey.self) { request in request.palette = request.palette ?? palette }
      .environment(\.bloomVideoToolbarFoot, topToolbar.toolbarTone == .onImage ? foot : nil)
      .onPreferenceChange(BloomTopToolbarOverlay.self) { overlay = $0 }
      .onPreferenceChange(BloomVideoUnderToolbar.self) { overVideo = $0 }
      // The navigation bar's foot on screen: where the screen's sticky rows are held.
      .onGeometryChange(for: Double.self) { Double($0.frame(in: .global).minY + $0.safeAreaInsets.top) } action: {
        stack.foot = $0
        foot = $0
      }
      .onChange(of: stackToolbar, initial: true) { _, now in stack.toolbar = now }
      .onChange(of: stackEdge, initial: true) { _, now in stack.edge = now }
      .onPreferenceChange(BloomScrollOffsetKey.self) { y in
        MainActor.assumeIsolated {
          // Only the reveal's first 20 points change what is drawn: past them the state holds still, so a scroll does not
          // re-render the toolbar at each frame.
          if topToolbar.reveal == .onScroll { scrollY = min(max(y, 0), Self.revealDistance) }
        }
      }
  }

  @ViewBuilder private func navigationContent(_ content: Content) -> some View {
    let field = topToolbar.searchField
    let editing = field.map { !$0.canCollapse || searchOpen } ?? false
    // A start-aligned inline title (Bloom's default, as Android's and the web's bars draw it) is the runtime's, beside the leading
    // controls: the system's inline title is centred.
    let leadingTitle = topToolbar.align == .start && topToolbar.titleDisplay == .inline
      && (topToolbar.drawsIdentity || !topToolbar.title.isEmpty)
    let stacked = measured(content)
      // Reserve the actual row below the navigation bar. The geometry reader
      // above observes the combined inset, which is also the sticky row's stop.
      .safeAreaInset(edge: .top, spacing: 0) {
        if let accessory = topToolbar.accessoryRow {
          accessory.padding(.horizontal, 12).padding(.vertical, 8)
        }
      }
    let titled = stacked.navigationTitle(editing || leadingTitle ? "" : topToolbar.title).toolbar {
      if editing, let field {
        ToolbarItem(placement: .principal) {
          BoundSearchField(field: field, focusOnOpen: field.canCollapse,
            dismiss: field.canCollapse ? { searchOpen = false } : nil)
        }
      }
      if !editing, let back = topToolbar.backAction, !topToolbar.backHidden {
        ToolbarItem(placement: leading) {
          Button(Icon(.arrowLeft))
            .style(.plain)
            .iconOnly()
            .bloomLabel(topToolbar.backText)
            .bloomOnPress(back)
            .environment(\.bloomInSystemToolbar, true)
        }
      }
      if !editing, !topToolbar.leading.isEmpty {
        ToolbarItemGroup(placement: leading) {
          ForEach(topToolbar.leading.indices, id: \.self) { topToolbar.leading[$0].environment(\.bloomInSystemToolbar, true) }
        }
      }
      if !editing, leadingTitle {
        if #available(iOS 26.0, macOS 26.0, *) {
          ToolbarItem(placement: leading) { identity.fixedSize() }.sharedBackgroundVisibility(.hidden)
        } else {
          ToolbarItem(placement: leading) { identity.fixedSize() }
        }
      } else if !editing, topToolbar.drawsIdentity {
        ToolbarItem(placement: .principal) { identity }
      }
      if !editing, !topToolbar.trailing.isEmpty {
        ToolbarItemGroup(placement: trailing) {
          ForEach(topToolbar.trailing.indices, id: \.self) { topToolbar.trailing[$0].environment(\.bloomInSystemToolbar, true) }
        }
      }
      if !editing, let field {
        ToolbarItem(placement: trailing) {
          SearchTrigger(field: field) { searchOpen = true }
        }
      }
    }
    let backed = titled
      .navigationBarBackButtonHidden(topToolbar.backHidden || topToolbar.backAction != nil)
      // The back swipe runs the toolbar's own back (`.onBack`), as Android's Back does (BackGesture.swift).
      .bloomBackGesture(ownBack: topToolbar.backAction)
    #if os(macOS)
    styled(backed)
    #else
    styled(backed.navigationBarTitleDisplayMode(topToolbar.titleDisplay == .large ? .large : .inline))
    #endif
  }

  /// The title drawn in the principal slot: its visual, label, subtitle and capsule, faded in with the scroll when it is revealed
  /// by it, and a press when it has one.
  @ViewBuilder private var identity: some View {
    let shown = topToolbar.reveal == .onDock ? stack.state.stuck : topToolbar.reveal == .onScroll ? scrollY / Self.revealDistance : 1
    let hidden = topToolbar.reveal == .onScroll && overVideo
    let face = topToolbar.identity
    .opacity(hidden ? 0 : shown)
    .animation(reduceMotion ? nil : .easeOut(duration: 0.2), value: hidden)
    if let run = topToolbar.titleActionRun {
      SwiftUI.Button(action: run) { face }
        .buttonStyle(.plain)
        .accessibilityLabel(topToolbar.titleActionLabel ?? topToolbar.title)
        .accessibilityHint(topToolbar.subtitleText ?? "")
    } else {
      face
    }
  }

  @ViewBuilder private func styled(_ content: some View) -> some View {
    #if os(macOS)
    if topToolbar.presentationStyle == .bar {
      content.toolbarBackground(palette.color(.background), for: .windowToolbar)
        .toolbarBackground(.visible, for: .windowToolbar)
    } else if topToolbar.presentationStyle == .floating {
      content.modifier(FloatingTopToolbarEdge(edge: topToolbar.edge, stack: stack))
    } else {
      content
    }
    #else
    if stackToolbar == .floating || stackToolbar == .bar {
      content.modifier(FloatingTopToolbarEdge(edge: topToolbar.edge, stack: stack, foot: foot, overVideo: overVideo, extendIntoSafeArea: topToolbar.extendIntoSafeArea != false))
    } else {
      content
    }
    #endif
  }
}

extension TopToolbar {
  @MainActor var identity: BloomToolbarIdentity {
    BloomToolbarIdentity(
      title: title,
      weight: weight ?? .medium,
      subtitle: subtitleText,
      visual: visual,
      stacked: layout == .stacked && visual != nil,
      capsule: appearance == .capsule,
      centred: align == .center
    )
  }
}

/// The TopToolbar of a panel or a transparent full-screen presentation without
/// a system navigation bar. Both hosts provide the same sizing and item slots.
struct TopToolbarRow<Identity: View>: View {
  let topToolbar: TopToolbar
  var dismiss: (@MainActor () -> Void)?
  @Binding var searchOpen: Bool
  let identity: Identity
  @Environment(\.bloomButtonStyle) private var inheritedStyle
  /// A standalone row has no surrounding stack to paint its edge.
  var standaloneFill: BloomColor? = nil

  var body: some View {
    SwiftUI.VStack(spacing: 0) { content }
      .environment(\.bloomInPanelToolbar, true)
      .environment(\.bloomButtonStyle, topToolbar.presentationStyle == .floating ? .glass : inheritedStyle)
      .background {
        if topToolbar.edge == .always, let standaloneFill {
          BloomTopToolbarScrim(progress: 1, fill: standaloneFill)
        }
      }
  }

  @ViewBuilder private var content: some View {
    let centered = topToolbar.align == .center
    let field = topToolbar.searchField
    let editing = field.map { !$0.canCollapse || searchOpen } ?? false
    SwiftUI.HStack(spacing: 8) {
      if editing, let field {
        BoundSearchField(field: field, focusOnOpen: field.canCollapse,
          dismiss: field.canCollapse ? { searchOpen = false } : nil)
      } else {
        SwiftUI.HStack(spacing: 8) {
          if let back = topToolbar.backAction, !topToolbar.backHidden {
            Button(Icon(.arrowLeft))
              .iconOnly().size(.lg).shape(.circle).style(.subtle).tint(.neutral)
              .bloomLabel(topToolbar.backText).bloomOnPress(back)
          }
          ForEach(topToolbar.leading.indices, id: \.self) { topToolbar.leading[$0] }
        }
        .frame(maxWidth: centered ? .infinity : nil, alignment: .leading)
        if topToolbar.title.isEmpty && !topToolbar.drawsIdentity {
          SwiftUI.Spacer(minLength: 0)
        } else {
          identity.frame(maxWidth: centered ? nil : .infinity, alignment: .leading)
        }
      }
      SwiftUI.HStack(spacing: 8) {
        if !editing {
          ForEach(topToolbar.trailing.indices, id: \.self) { topToolbar.trailing[$0] }
          if let field { SearchTrigger(field: field) { searchOpen = true } }
        }
        if let dismiss {
          Button(Icon(.close))
            .iconOnly().size(.lg).shape(.circle).style(.subtle).tint(.neutral)
            .bloomLabel(String.common(.close)).bloomOnPress(dismiss)
        }
      }
      .frame(maxWidth: centered && !editing ? .infinity : nil, alignment: .trailing)
    }
    .padding(8)
    if let row = topToolbar.accessoryRow { row.padding(.horizontal, 12).padding(.bottom, 8) }
  }
}

/// A top toolbar's title block (Chrome.kt's `ToolbarIdentity`): the label in `headline-medium` (16 on 22, 500) and the app's visual
/// (an avatar, a cluster of them) beside it, 8 apart, or stacked above it, 4 apart; the subtitle under the label in `body-2` (13 on
/// 18) in the secondary text. A capsule is a glass island 24 round around the label and subtitle: 14 × 6 in and 44 high at least,
/// 10 × 4 in when stacked.
struct BloomToolbarIdentity: View {
  let title: String
  let weight: Tokens.Weight
  let subtitle: String?
  let visual: AnyView?
  let stacked: Bool
  let capsule: Bool
  let centred: Bool

  var body: some View {
    let alignment: HorizontalAlignment = centred ? .center : .leading
    if let visual {
      if stacked {
        SwiftUI.VStack(alignment: alignment, spacing: 4) {
          visual
          named
        }
      } else {
        SwiftUI.HStack(alignment: .center, spacing: 8) {
          visual
          named
        }
      }
    } else {
      named
    }
  }

  @ViewBuilder private var named: some View {
    if !title.isEmpty || subtitle != nil {
      if capsule {
        lines
          .padding(.horizontal, stacked ? 10 : 14)
          .padding(.vertical, stacked ? 4 : 6)
          .frame(minHeight: stacked ? nil : 44)
          .bloomMaterial(.glass(.regular), in: RoundedRectangle(cornerRadius: 24, style: .continuous))
      } else {
        lines
      }
    }
  }

  private var lines: some View {
    SwiftUI.VStack(alignment: centred ? .center : .leading, spacing: 0) {
      if !title.isEmpty {
        Text(title)
          .lines(1)
          .bloomFont(16)
          .bloomLeading(22)
          .bloomWeight(weight)
          .accessibilityAddTraits(.isHeader)
      }
      if let subtitle {
        Text(subtitle)
          .lines(1)
          .bloomFont(13)
          .bloomLeading(18)
          .bloomForeground(BloomColor(.muted))
      }
    }
  }
}

/// The stack draws a single gradient behind the navigation bar, including the fill of a docking strip.
/// Standalone titles and explicit soft edges keep the system's scroll-edge effect.
struct FloatingTopToolbarEdge: ViewModifier {
  let edge: Tokens.ScrollEdge
  var stack: BloomChromeStack?
  var foot = 0.0
  var overVideo = false
  var extendIntoSafeArea = true

  @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @Environment(\.bloomPalette) private var palette

  @ViewBuilder func body(content: Content) -> some View {
    #if os(iOS)
    let ownEdge = stack != nil && (edge == .auto || edge == .always)
    #else
    let ownEdge = false
    #endif
    if #available(iOS 26.0, macOS 26.0, *) {
      filling(
        content
          .scrollEdgeEffectStyle(.soft, for: .top)
          .scrollEdgeEffectHidden(ownEdge || edge == .none || reduceTransparency || overVideo, for: .top))
    } else {
      filling(content)
    }
  }

  @ViewBuilder private func filling(_ view: some View) -> some View {
    #if os(macOS)
    view
    #else
    if let stack {
      let state = stack.state
      view.toolbarBackground(.hidden, for: .navigationBar)
        .overlay(alignment: .top) {
          GeometryReader { proxy in
            // Both coordinates are in the window, including when the screen lives in a sheet.
            let height = max(0, foot - Double(proxy.frame(in: .global).minY))
            BloomTopToolbarScrim.gradient(palette.color(BloomColor(.surfaceFill)), height: height, edge: state.edge, fill: state.fill)
              .frame(height: height)
              .opacity(overVideo ? 0 : 1)
              .animation(reduceMotion ? nil : .easeOut(duration: 0.2), value: overVideo)
          }
          .ignoresSafeArea(.container, edges: extendIntoSafeArea ? .top : [])
          .allowsHitTesting(false)
          .accessibilityHidden(true)
        }
    } else {
      view
    }
    #endif
  }
}

extension View {
  public func bloomTopToolbar(_ topToolbar: TopToolbar) -> some View {
    modifier(NavigationTopToolbar(topToolbar: topToolbar))
  }

  /// `.topToolbar(screenToolbar())` of a function the program declares to return a view (`func screenToolbar() -> View`): the
  /// toolbar it makes. Anything else is no toolbar.
  @_disfavoredOverload @ViewBuilder public func bloomTopToolbar<Bar: View>(_ bar: Bar) -> some View {
    if let topToolbar = bar as? TopToolbar { bloomTopToolbar(topToolbar) } else { self }
  }
}

/// A top toolbar is a view where the program says so (a function returning `View` that makes one, as on Android and the web): it
/// configures its destination's navigation bar through `.topToolbar(…)`, and drawn where a view goes it is nothing, but a media's
/// (`.presentation(.media)`), which is drawn where it is written ([MediaToolbar]).
extension TopToolbar: View {
  @ViewBuilder public var body: some View {
    if presentationStyle == .media { MediaToolbar(topToolbar: self) } else { EmptyView() }
  }
}

/// `.presentation(.media)`, as the DOM's `bl-media-toolbar` and Compose's `MediaToolbar` draw it: the toolbar of a piece of media, drawn
/// over it where it is written (a story's author, time, sound and menu over its picture), in the flow: its title the app's view across
/// the title's room, its items as written, 8 apart, and after them the close of the sheet the media is shown in (`bloomSheetDismiss`),
/// drawn as the media's own controls are: the glyph alone, plain, white over the picture. It speaks for no screen (no Back, no bar).
struct MediaToolbar: View {
  let topToolbar: TopToolbar
  @Environment(\.bloomSheetDismiss) private var dismiss

  var body: some View {
    SwiftUI.HStack(alignment: .center, spacing: 8) {
      ForEach(topToolbar.leading.indices, id: \.self) { topToolbar.leading[$0] }
      SwiftUI.Group {
        if let visual = topToolbar.visual {
          visual
        } else if !topToolbar.title.isEmpty {
          Text(topToolbar.title).lines(1).bloomWeight(topToolbar.weight ?? .medium)
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      ForEach(topToolbar.trailing.indices, id: \.self) { topToolbar.trailing[$0] }
      if let dismiss {
        Button(Icon(.close).bloomForeground(.white))
          .iconOnly()
          .style(.plain)
          .tint(.neutral)
          .bloomLabel(String.common(.close))
          .bloomOnPress(dismiss)
      }
    }
    .frame(maxWidth: .infinity)
  }
}
#endif
