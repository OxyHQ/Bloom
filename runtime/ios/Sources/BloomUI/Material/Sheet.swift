// The detached sheet: today's Bloom sheet on iOS (src/bottom-sheet/BottomSheetBase.tsx,
// pan-dismiss.ts, src/dialog/SheetShell.tsx), which the system's `.sheet` cannot draw (it is
// attached to the screen's edges). It floats 16 from the sides and the bottom, rounded all round,
// on the one material, over `BloomBackdrop`; it rises with the sheet spring, follows a drag down
// (a drag up gives a third), and closes past the dismiss rule, the backdrop fading with it. Menus
// and selects present as this sheet on iOS, as today.
#if canImport(SwiftUI)
import Bloom
import SwiftUI

/// The sheet's numbers (today's), in points.
public enum BloomSheetMetrics {
  public static let gap = 16.0
  /// SheetShell's (menus, selects, context menus); the raw BottomSheet's is 24, a Dialog's 28.
  public static let radius = 20.0
  public static let maxWidth = 500.0
  /// The raw BottomSheet can hold a wider form than a menu or settings selector.
  public static let panelMaxWidth = 800.0
  public static let padding = 20.0
  /// The grabber: 35 × 5, radius 3, 8 from the top of a 20 tall strip, the foreground at 0.5.
  public static let grabber = (width: 35.0, height: 5.0, top: 8.0, strip: 20.0)
  /// A drag above the rest moves the sheet a third as far.
  public static let overdrag = 0.3
  /// How far the sheet shrinks as it travels the screen's height (1 → 0.95).
  public static let travelScale = 0.05

  /// pan-dismiss.ts: close on a fling down, or past the distance unless flung back up.
  public static func closes(distance: Double, velocity: Double, screenHeight: Double) -> Bool {
    velocity > 900 || (distance > max(140, 0.25 * screenHeight) && velocity > -300)
  }
}

// A nested presenter can be a button inside the rounded card. Its layer belongs to the
// covering viewport, outside the parent card's clip, drag gesture and content padding.
public struct BloomSheetGlassIdentity: Hashable, Sendable {
  let id: String
  let namespace: Namespace.ID

  public init(_ id: String, in namespace: Namespace.ID) { self.id = id; self.namespace = namespace }
}

private struct NestedSheet: Identifiable {
  let id: Namespace.ID
  let glassIdentity: BloomSheetGlassIdentity?
  let view: AnyView
}

private struct SheetRequests {
  var layers: [NestedSheet] = []
  var sources: [BloomSheetGlassIdentity: Anchor<CGRect>] = [:]
  var menus: [BloomSheetGlassIdentity: SheetMenu] = [:]
}

private struct NestedSheets: PreferenceKey {
  static var defaultValue: SheetRequests { SheetRequests() }
  static func reduce(value: inout SheetRequests, nextValue: () -> SheetRequests) {
    let next = nextValue()
    value.layers.append(contentsOf: next.layers)
    value.sources.merge(next.sources) { _, rhs in rhs }
    value.menus.merge(next.menus) { _, rhs in rhs }
  }
}
// The scene claims only the sources of its presented sheets. Stable identities leave the
// original control, its layout and its state in place while its actual paint crosses into the card.
private struct PresentedSheetSources: PreferenceKey, EnvironmentKey {
  static var defaultValue: Set<BloomSheetGlassIdentity> { [] }
  static func reduce(value: inout Set<BloomSheetGlassIdentity>, nextValue: () -> Set<BloomSheetGlassIdentity>) {
    value.formUnion(nextValue())
  }
}
private struct SourcePaintID: Hashable { let id: String }

// A system popover lives in a separate window. A menu paired with a sheet must
// instead occupy the sheet's source slot, so its *live* bounds are the first
// frame of the transition. Only an open menu publishes rows.
private struct SheetMenu {
  let content: AnyView
  let presented: Binding<Bool>
  let width: CGFloat
  let trigger: Anchor<CGRect>
}

private struct MenuSourceKey: EnvironmentKey { static let defaultValue: BloomSheetGlassIdentity? = nil }
private struct SheetMenuKey: EnvironmentKey { static var defaultValue: SheetMenu? { nil } }

extension EnvironmentValues {
  var bloomMenuSource: BloomSheetGlassIdentity? {
    get { self[MenuSourceKey.self] }
    set { self[MenuSourceKey.self] = newValue }
  }
  fileprivate var sheetMenu: SheetMenu? {
    get { self[SheetMenuKey.self] }
    set { self[SheetMenuKey.self] = newValue }
  }
}

extension View {
  func bloomSheetMenu<Rows: View>(_ source: BloomSheetGlassIdentity, presented: Binding<Bool>, width: CGFloat,
    @ViewBuilder rows: @escaping () -> Rows) -> some View {
    let visible = presented.wrappedValue
    return transformAnchorPreference(key: NestedSheets.self, value: .bounds) { requests, anchor in
      if visible {
        requests.menus[source] = SheetMenu(content: AnyView(rows()), presented: presented, width: width, trigger: anchor)
      }
    }
  }
}

private struct SheetSourceAnchor: EnvironmentKey { static let defaultValue: Anchor<CGRect>? = nil }

private struct SheetSceneInsets: EnvironmentKey { static let defaultValue: EdgeInsets? = nil }

private struct InDetachedSheet: EnvironmentKey { static let defaultValue = false }

/// What closes the sheet a view is drawn in (the web's `sheetDismiss`, Compose's `LocalSheetDismiss`): a media's toolbar ends with it
/// (`TopToolbar(…).presentation(.media)`). None outside a sheet.
private struct BloomSheetSettledKey: EnvironmentKey { static let defaultValue = true }

extension EnvironmentValues {
  /// Whether the sheet a view is drawn in has finished opening (its card at rest); true outside a sheet. A field's `.focusWhenPresented()`
  /// waits for it ([FocusWhenPresented]), so the keyboard rises once the card is up, as the DOM's and Android's sheets do.
  public var bloomSheetSettled: Bool {
    get { self[BloomSheetSettledKey.self] }
    set { self[BloomSheetSettledKey.self] = newValue }
  }
}

/// `.focusWhenPresented()`: the field takes the focus once when it appears, or, in a sheet still opening, once the sheet has finished opening
/// (`bloomSheetSettled`); a sheet opened again draws its content again, which asks again.
struct FocusWhenPresented: ViewModifier {
  let enabled: Bool
  let focus: @MainActor () -> Void
  @Environment(\.bloomSheetSettled) private var settled
  @State private var asked = false

  func body(content: Content) -> some View {
    content
      .onAppear { ask() }
      .onChange(of: settled) { _, _ in ask() }
  }

  private func ask() {
    guard enabled, settled, !asked else { return }
    asked = true
    focus()
  }
}

private struct BloomSheetDismissKey: EnvironmentKey { static var defaultValue: (@MainActor () -> Void)? { nil } }
extension EnvironmentValues {
  public var bloomSheetDismiss: (@MainActor () -> Void)? {
    get { self[BloomSheetDismissKey.self] }
    set { self[BloomSheetDismissKey.self] = newValue }
  }
}

extension EnvironmentValues {
  fileprivate var presentedSheetSources: Set<BloomSheetGlassIdentity> {
    get { self[PresentedSheetSources.self] }
    set { self[PresentedSheetSources.self] = newValue }
  }
  var sheetSourceAnchor: Anchor<CGRect>? {
    get { self[SheetSourceAnchor.self] }
    set { self[SheetSourceAnchor.self] = newValue }
  }
  fileprivate var sheetSceneInsets: EdgeInsets? {
    get { self[SheetSceneInsets.self] }
    set { self[SheetSceneInsets.self] = newValue }
  }
  fileprivate var inDetachedSheet: Bool {
    get { self[InDetachedSheet.self] }
    set { self[InDetachedSheet.self] = newValue }
  }
}

private struct SheetPresentations: ViewModifier {
  @Environment(\.presentedSheetSources) private var inherited
  @State private var active: Set<BloomSheetGlassIdentity> = []

  func body(content: Content) -> some View {
    content
      .environment(\.presentedSheetSources, inherited.union(active))
      .onPreferenceChange(PresentedSheetSources.self) { active = $0 }
      .transformPreference(PresentedSheetSources.self) { $0 = [] }
      .overlayPreferenceValue(NestedSheets.self) { requests in
        SwiftUI.ZStack {
          ForEach(requests.layers) { layer in
            layer.view
              .environment(\.sheetSourceAnchor, layer.glassIdentity.flatMap { requests.sources[$0] })
              .environment(\.sheetMenu, layer.glassIdentity.flatMap { requests.menus[$0] })
          }
        }
      }
      .transformPreference(NestedSheets.self) { $0 = SheetRequests() }
  }
}

private struct SheetAccessibilityName: ViewModifier {
  let label: String?
  func body(content: Content) -> some View {
    if let label { content.accessibilityLabel(SwiftUI.Text(verbatim: label)) } else { content }
  }
}

private struct SheetShape: Shape {
  var radius: CGFloat
  var detached: Bool
  func path(in rect: CGRect) -> Path {
    var path = RoundedRectangle(cornerRadius: radius, style: .continuous).path(in: rect)
    if !detached {
      path.addRect(CGRect(x: rect.minX, y: rect.midY, width: rect.width, height: rect.height / 2))
    }
    return path
  }
}

private struct DetachedSheet<Body: View>: ViewModifier {
  @Binding var isPresented: Bool
  let radius: Double
  let maxWidth: Double
  let material: BloomMaterial
  let detached: Bool
  let showDragIndicator: Bool
  var handleOnly: Bool = false
  let label: String?
  let glassIdentity: BloomSheetGlassIdentity?
  let glassTransition: Tokens.GlassTransition?
  let dialog: DialogPresentation?
  var bleed = false
  var scrollable = true
  var backdrop: BloomColor? = nil
  var fraction: Double? = nil
  let onDismissed: (@MainActor () -> Void)?
  let sheet: () -> Body
  @Environment(\.inDetachedSheet) private var nested
  // The overlay belongs to the scene, but the panel belongs to its opener.
  // Forward the local theme and language without moving host or focus state.
  @Environment(\.bloomPalette) private var palette
  @Environment(\.bloomRecipe) private var recipe
  @Environment(\.bloomLocale) private var locale
  @Environment(\.layoutDirection) private var direction
  @Namespace private var identity

  func body(content: Content) -> some View {
    if nested {
      register(content)
    } else {
      register(content.accessibilityHidden(isPresented)).modifier(SheetPresentations())
    }
  }

  private var pair: BloomSheetGlassIdentity? {
    glassIdentity ?? (glassTransition == .matchedGeometry ? BloomSheetGlassIdentity("sheet", in: identity) : nil)
  }

  private func register<V: View>(_ view: V) -> some View {
    let key = pair
    return view
      .environment(\.bloomMenuSource, glassTransition == .matchedGeometry ? key : nil)
      .modifier(SheetSourcePaint(identity: glassIdentity == nil ? key : nil))
      .transformAnchorPreference(key: NestedSheets.self, value: .bounds) { requests, anchor in
        if glassIdentity == nil, let key { requests.sources[key] = anchor }
        requests.layers.append(NestedSheet(id: identity, glassIdentity: key, view: AnyView(presentation)))
      }
      .transformPreference(PresentedSheetSources.self) { active in
        if isPresented, glassTransition != .materialize, let key { active.insert(key) }
      }
  }

  private var presentation: some View {
    SheetLayer(isPresented: $isPresented, radius: radius, maxWidth: maxWidth, material: material, detached: detached,
      showDragIndicator: showDragIndicator, handleOnly: handleOnly, label: label, glassTransition: glassTransition, glassIdentity: pair,
      dialog: dialog, bleed: bleed, scrollable: scrollable, backdrop: backdrop, fraction: fraction, onDismissed: onDismissed, sheet: sheet)
      .environment(\.bloomRecipe, recipe)
      .environment(\.bloomPalette, palette)
      .environment(\.bloomLocale, locale)
      .environment(\.layoutDirection, direction)
  }
}

private struct SheetLayer<Body: View>: View {
  @Binding var isPresented: Bool
  let radius: Double
  let maxWidth: Double
  let material: BloomMaterial
  let detached: Bool
  let showDragIndicator: Bool
  var handleOnly: Bool = false
  let label: String?
  let glassTransition: Tokens.GlassTransition?
  let glassIdentity: BloomSheetGlassIdentity?
  let dialog: DialogPresentation?
  var bleed = false
  var scrollable = true
  var backdrop: BloomColor? = nil
  var fraction: Double? = nil
  /// Choose once per presentation, including its exit. Resizing can reflow the same card without replacing its content.
  @State private var heldSurface: DialogSurface?
  @Environment(\.layoutDirection) private var direction
  /// `.onDismissed { … }`: run once the sheet has gone, however it was closed ([SheetExit]).
  let onDismissed: (@MainActor () -> Void)?
  @State private var exit = SheetExit()
  /// The card has finished opening: its enter's end ([SheetEntry]), for what waits for it (`bloomSheetSettled`).
  @State private var entry = SheetEntry()
  @State private var settled = false
  @Namespace private var movement
  @Environment(\.sheetSourceAnchor) private var sourceAnchor
  @Environment(\.sheetMenu) private var menu
  @Environment(\.sheetSceneInsets) private var sceneInsets
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  let sheet: () -> Body
  @GestureState(resetTransaction: Transaction(animation: BloomMotion.sheet()))
  private var pan = SheetPan()
  @State private var panEnd = SheetPanEnd()
  @State private var bodyAtTop = true
  @State private var height = 1.0
  @Environment(\.bloomPalette) private var palette

  var body: some View {
    GeometryReader { viewport in
      let insets = sceneInsets ?? viewport.safeAreaInsets
      GeometryReader { full in layer(full, safeArea: insets) }
        .environment(\.sheetSceneInsets, insets)
        .ignoresSafeArea(.container)
    }
    .allowsHitTesting(isPresented || menu != nil)
    .accessibilityHidden(!isPresented && menu == nil)
    .onAppear {
      exit.appeared(presented: isPresented)
      entry.appeared(presented: isPresented)
      // A sheet drawn already up (a route's) is at rest.
      settled = isPresented
    }
    .transaction { if reduceMotion { $0.animation = nil } }
    .onChange(of: isPresented) { open in
      panEnd.last = SheetPan()
      if !open {
        bodyAtTop = true
        settled = false
      }
    }
  }

  private func layer(_ proxy: GeometryProxy, safeArea: EdgeInsets) -> some View {
    let offset = pan.offset(in: proxy.size)
    let source = !reduceMotion && glassTransition != .materialize ? sourceAnchor.map { proxy[$0] } : nil
    let surface = heldSurface ?? dialog?.surface(at: proxy.size.width, direction: direction) ?? .bottom
    let alignment = surface.alignment
    return SwiftUI.ZStack(alignment: .bottom) {
      SwiftUI.ZStack {
        if isPresented {
          let presence = min(max(1 - offset / max(height, 1), 0), 1)
          SwiftUI.Group {
            if let backdrop {
              palette.color(backdrop).opacity(presence).ignoresSafeArea()
            } else {
              BloomBackdrop(progress: presence)
            }
          }
          .contentShape(Rectangle())
          .onTapGesture { isPresented = false }
          .transition(.opacity)
        } else if let menu {
          SwiftUI.Color.clear.contentShape(Rectangle())
            .onTapGesture { menu.presented.wrappedValue = false }
            .accessibilityHidden(true)
        }
      }
      // The backdrop is the last to go (its fade outlasts the card's leave): its leave's end is the sheet's.
      .transaction { exit.observe(&$0, presented: isPresented, then: onDismissed) }
      .animation(reduceMotion ? nil : BloomMotion.sheetFade, value: isPresented)
      SwiftUI.ZStack(alignment: alignment) {
        if isPresented {
          panel(proxy, safeArea: safeArea, matched: source != nil, surface: surface)
            .onAppear { if dialog != nil { heldSurface = surface } }
            .onDisappear { if dialog != nil { heldSurface = nil } }
            .transition(source != nil || glassTransition == .materialize || reduceMotion ? .opacity : surface.transition)
            .accessibilityElement(children: .contain)
            .modifier(SheetAccessibilityName(label: label))
            .accessibilityAddTraits(.isModal)
            .accessibilityAction(.escape) { isPresented = false }
        } else if let menu {
          let shape = RoundedRectangle(cornerRadius: CGFloat(BloomMenuMetrics.prominentRadius), style: .continuous)
          SheetMenuLayout(trigger: proxy[menu.trigger], width: menu.width, insets: safeArea) {
            menu.content
              .environment(\.bloomMenuSource, nil)
              .bloomMaterial(.glass(.overlay), in: shape)
              .clipShape(shape)
              .matchedGeometryEffect(id: "card", in: movement)
              .accessibilityElement(children: .contain)
              .accessibilityAddTraits(.isModal)
              .accessibilityAction(.escape) { menu.presented.wrappedValue = false }
          }
          .transition(.opacity)
        } else if let source, !source.isEmpty {
          // Retain the source layout as the card’s return destination, without drawing or
          // announcing another control.
          SwiftUI.Color.clear
            .matchedGeometryEffect(id: "card", in: movement)
            .frame(width: source.width, height: source.height)
            .position(x: source.midX, y: source.midY)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
        }
      }
      // The card's enter carries the opening: once it is done the sheet is settled.
      .transaction { entry.observe(&$0, presented: isPresented) { settled = true } }
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: alignment)
      .padding(surface == .center ? safeArea : EdgeInsets())
      .animation(reduceMotion ? nil : (isPresented ? BloomMotion.sheetEnter : BloomMotion.sheetFade), value: menu != nil)
      .animation(reduceMotion ? nil : (isPresented ? BloomMotion.sheetEnter : BloomMotion.sheetLeave), value: isPresented)
    }
    .modifier(SheetPresentations())
    .onChange(of: proxy.size) { _ in panEnd.last = SheetPan() }
  }

  @ViewBuilder private func panel(
    _ proxy: GeometryProxy, safeArea: EdgeInsets, matched: Bool, surface: DialogSurface
  ) -> some View {
    if case .side(let edge) = surface, let dialog {
      sidePanel(dialog, edge: edge, size: proxy.size, safeArea: safeArea)
    } else {
      card(proxy, safeArea: safeArea, matched: matched, centered: surface == .center)
    }
  }

  /// Side panels run to the edge of the scene. Keep the controls inside
  /// its safe area, round only the free corners, and leave list gestures
  /// to the content instead of installing the bottom sheet's drag.
  private func sidePanel(
    _ dialog: DialogPresentation, edge: SwiftUI.HorizontalEdge, size: CGSize, safeArea: EdgeInsets
  ) -> some View {
    let leading = edge == .leading
    let free = CGFloat(radius)
    let shape = UnevenRoundedRectangle(
      topLeadingRadius: leading ? 0 : free, bottomLeadingRadius: leading ? 0 : free,
      bottomTrailingRadius: leading ? free : 0, topTrailingRadius: leading ? free : 0)
    let insets = EdgeInsets(top: safeArea.top, leading: leading ? safeArea.leading : 0,
      bottom: safeArea.bottom, trailing: leading ? 0 : safeArea.trailing)
    let body = SwiftUI.VStack(spacing: 0) { sheet() }.padding(CGFloat(BloomSheetMetrics.padding))
    return SwiftUI.Group {
      if dialog.scrollable {
        SheetBodyViewport(maxHeight: max(0, size.height - insets.top - insets.bottom), scrollable: scrollable) { body }
      } else {
        body.bloomBottomToolbarSilenced()
      }
    }
    .environment(\.inDetachedSheet, true)
    .environment(\.bloomPalette, palette.onSurface(material.solidGlassColor(in: palette)))
    .environment(\.bloomInsideNavigation, false)
    .environment(\.bloomSheetDismiss, showDragIndicator ? dismiss : nil)
    .environment(\.bloomSheetSettled, settled)
    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    .padding(insets)
    .frame(width: dialog.sideWidth(in: size.width))
    .bloomMaterial(material, in: shape)
    .clipShape(shape)
    .contentShape(shape)
  }

  private func card(_ proxy: GeometryProxy, safeArea: EdgeInsets, matched: Bool, centered: Bool) -> some View {
    let screen = Double(proxy.size.height)
    let layout: SheetBounds
    if let dialog, centered {
      layout = SheetBounds(centered: dialog, viewport: proxy.size, safeArea: safeArea)
    } else {
      let available = proxy.size.width - (detached ? 2 * BloomSheetMetrics.gap : 0)
      layout = SheetBounds(viewport: proxy.size, top: safeArea.top, bottom: safeArea.bottom,
        maxWidth: bleed ? available : (dialog?.widthLimit(available: available, centered: false) ?? CGFloat(maxWidth)),
        detached: detached, maxHeightRatio: fraction ?? dialog?.heightRatio)
    }
    let bottom = layout.bottom
    let offset = pan.offset(in: proxy.size)
    let showsHandle = showDragIndicator && !centered
    let handleHeight = showsHandle ? BloomSheetMetrics.grabber.strip : 0
    let toolbarDismiss = (dialog == nil || showDragIndicator) && !(showsHandle && handleOnly)
    let shape = SheetShape(radius: CGFloat(radius), detached: detached || centered)
    return SwiftUI.VStack(spacing: 0) {
      if showsHandle {
        Capsule()
        .fill(palette.color(BloomColor(.foreground, opacity: 0.5)))
        .frame(width: CGFloat(BloomSheetMetrics.grabber.width), height: CGFloat(BloomSheetMetrics.grabber.height))
        .padding(.top, CGFloat(BloomSheetMetrics.grabber.top))
        .frame(height: CGFloat(BloomSheetMetrics.grabber.strip), alignment: .top)
        .frame(maxWidth: .infinity)
        .contentShape(Rectangle())
        .onTapGesture { isPresented = false }
        .simultaneousGesture(drag(viewport: proxy.size, fromHandle: true))
        .accessibilityLabel(String.common(.close))
        .accessibilityAddTraits(.isButton)
      }
      SheetBodyViewport(maxHeight: max(0, layout.height - handleHeight), scrollable: scrollable) {
        SwiftUI.VStack(spacing: 0) { sheet() }
          .environment(\.inDetachedSheet, true)
          .environment(\.bloomPalette, palette.onSurface(material.solidGlassColor(in: palette)))
          // This card is hosted outside the opening screen's navigation stack.
          .environment(\.bloomInsideNavigation, false)
          .environment(\.bloomSheetDismiss, toolbarDismiss ? dismiss : nil)
          .environment(\.bloomSheetSettled, settled)
          .padding(bleed ? 0 : CGFloat(BloomSheetMetrics.padding))
          .padding(.bottom, detached || centered || bleed ? 0 : safeArea.bottom)
          .frame(height: scrollable && fraction != nil ? max(0, layout.height - handleHeight) : nil)
      }
      .onPreferenceChange(SheetScrolled.self) { bodyAtTop = !$0 }
      .simultaneousGesture(drag(viewport: proxy.size, fromHandle: false), including: centered ? .subviews : .all)
    }
    .frame(maxWidth: .infinity)
    .bloomMaterial(material, in: shape)
    .clipShape(shape)
    .modifier(SheetMatchedCard(enabled: matched, namespace: movement, identity: glassIdentity))
    // Propose the resting height *outside* the match. A non-scrolling preview
    // must accept the height of the menu as well as its width on the first frame.
    .frame(height: !scrollable && fraction != nil ? layout.height : nil)
    .background {
      GeometryReader { sheet in
        SwiftUI.Color.clear
          .onAppear { height = Double(sheet.size.height) + bottom }
          .onChange(of: sheet.size.height + bottom) { height = Double($0) }
      }
    }
    .padding(.horizontal, layout.side)
    .animation(reduceMotion ? nil : BloomMotion.expand, value: centered ? dialog?.maxWidth : nil)
    .padding(.bottom, CGFloat(bottom))
    .scaleEffect(CGFloat(1 - BloomSheetMetrics.travelScale * min(max(offset, 0) / max(screen, 1), 1)), anchor: .bottom)
    .offset(y: CGFloat(offset))
  }

  /// What closes this sheet, for what it draws (`bloomSheetDismiss`).
  private var dismiss: @MainActor () -> Void {
    let presented = $isPresented
    return { presented.wrappedValue = false }
  }

  private func drag(viewport: CGSize, fromHandle: Bool) -> some Gesture {
    DragGesture(minimumDistance: 8, coordinateSpace: .global)
      .updating($pan) { value, state, transaction in
        transaction.animation = nil
        state.update(value.translation, viewport: viewport, fromHandle: fromHandle, bodyAtTop: bodyAtTop)
        panEnd.last = state
      }
      .onEnded { value in
        defer { panEnd.last = SheetPan() }
        if panEnd.last.closes(value.translation.height, velocity: value.velocity.height, in: viewport) {
          isPresented = false
        }
      }
  }
}

/// SwiftUI resets GestureState before onEnded in AppKit. Keep the last decision separately
/// for that callback. This plain reference never publishes drag frames or drives presentation.
private final class SheetPanEnd { var last = SheetPan() }

/// When a sheet has gone (`.onDismissed`): the transaction that takes its backdrop away (its `presented` turned false, whoever closed it:
/// the backdrop, a drag, the handle, escape, the owner) carries the fade, and the action runs once that animation is done, the backdrop
/// and the card both off the screen. With no animation (reduced motion) it runs as soon as they are gone. Reopened before the end, the
/// sheet never went, and nothing runs. A plain reference: it publishes nothing and drives no drawing.
@MainActor final class SheetExit {
  private var presented = false
  private var closings = 0

  /// Where it starts: a sheet drawn already up (a route's) has a close to wait for too.
  func appeared(presented now: Bool) { presented = now }

  func observe(_ transaction: inout Transaction, presented now: Bool, then action: (@MainActor () -> Void)?) {
    defer { presented = now }
    guard presented, !now else { return }
    closings += 1
    guard let action else { return }
    let closing = closings
    let fire: @MainActor () -> Void = { [weak self] in
      guard let self, !self.presented, self.closings == closing else { return }
      action()
    }
    if transaction.animation == nil || transaction.disablesAnimations {
      Task { @MainActor in fire() }
    } else {
      transaction.addAnimationCompletion(criteria: .removed) { MainActor.assumeIsolated { fire() } }
    }
  }
}

/// When a sheet has finished opening (`bloomSheetSettled`): the transaction that brings its card in (its `presented` turned true) carries the
/// enter, and the action runs once that animation is done, the card at rest. With no animation (reduced motion) it runs at once. Closed before
/// the end, the sheet never settled, and nothing runs. A plain reference, as [SheetExit].
@MainActor final class SheetEntry {
  private var presented = false
  private var openings = 0

  func appeared(presented now: Bool) { presented = now }

  func observe(_ transaction: inout Transaction, presented now: Bool, then action: @escaping @MainActor () -> Void) {
    defer { presented = now }
    guard !presented, now else { return }
    openings += 1
    let opening = openings
    let fire: @MainActor () -> Void = { [weak self] in
      guard let self, self.presented, self.openings == opening else { return }
      action()
    }
    if transaction.animation == nil || transaction.disablesAnimations {
      Task { @MainActor in fire() }
    } else {
      transaction.addAnimationCompletion(criteria: .logicallyComplete) { MainActor.assumeIsolated { fire() } }
    }
  }
}

/// Ownership is decided once per drag. A child that reaches its top during a swipe keeps that
/// swipe. GestureState discards the owner and its translation on cancellation or completion.
struct SheetPan {
  private enum Owner { case undecided, sheet(CGSize), content }
  private var owner = Owner.undecided
  private var distance: CGFloat = 0

  mutating func update(_ translation: CGSize, viewport: CGSize, fromHandle: Bool, bodyAtTop: Bool) {
    if case .undecided = owner {
      let vertical = abs(translation.height) > abs(translation.width)
      owner = vertical && (fromHandle || (bodyAtTop && translation.height > 0)) ? .sheet(viewport) : .content
    }
    if case .sheet(let startSize) = owner, startSize != viewport { owner = .content }
    distance = translation.height
  }

  func offset(in viewport: CGSize) -> CGFloat {
    guard case .sheet(let startSize) = owner, startSize == viewport else { return 0 }
    return distance >= 0 ? distance : distance * BloomSheetMetrics.overdrag
  }

  func closes(_ distance: CGFloat, velocity: CGFloat, in viewport: CGSize) -> Bool {
    guard case .sheet(let startSize) = owner, startSize == viewport, distance > 0 else { return false }
    return BloomSheetMetrics.closes(distance: distance, velocity: velocity, screenHeight: viewport.height)
  }
}

struct SheetBounds {
  let side, bottom, height: CGFloat
  init(viewport: CGSize, top: CGFloat, bottom: CGFloat, maxWidth: CGFloat, detached: Bool, maxHeightRatio: Double? = nil) {
    let gap = detached ? BloomSheetMetrics.gap : 0
    side = max(gap, (viewport.width - maxWidth) / 2)
    self.bottom = detached ? bottom + gap : 0
    let available = max(0, viewport.height - top - gap - self.bottom)
    let ratio = maxHeightRatio ?? (viewport.width >= BloomSheetMetrics.panelMaxWidth ? 0.85 : 1)
    height = min(available, viewport.height * max(0, ratio))
  }

  /// The layer centres the card in the safe rectangle. Keep 20 points on each side inside that rectangle.
  init(centered dialog: DialogPresentation, viewport: CGSize, safeArea: EdgeInsets) {
    let gutter = BloomDialogMetrics.cardGutter
    let safeWidth = max(0, viewport.width - safeArea.leading - safeArea.trailing)
    let limit = dialog.widthLimit(available: max(0, safeWidth - 2 * gutter), centered: true)
    side = max(gutter, (safeWidth - limit) / 2)
    bottom = 0
    let safeHeight = max(0, viewport.height - safeArea.top - safeArea.bottom)
    height = min(safeHeight, viewport.height * max(0, dialog.heightRatio ?? BloomDialogMetrics.cardMaxHeightRatio))
  }
}

private struct SheetScrolled: PreferenceKey {
  static let defaultValue = false
  static func reduce(value: inout Bool, nextValue: () -> Bool) { value = nextValue() || value }
}

/// Propose both the intrinsic and the available height. A paragraph keeps every line; an
/// authored ScrollView or virtualized List gets a finite viewport and keeps its native scroll.
private struct SheetBodyLayout: Layout {
  var available: CGFloat
  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    guard let body = subviews.first else { return .zero }
    let ideal = body.sizeThatFits(.init(width: proposal.width, height: nil))
    let bounded = body.sizeThatFits(.init(width: proposal.width, height: available))
    return CGSize(width: proposal.width ?? ideal.width, height: max(ideal.height, min(available, bounded.height)))
  }
  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    subviews.first?.place(at: bounds.origin, anchor: .topLeading, proposal: .init(bounds.size))
  }
}

private struct SheetBodyViewport<Content: View>: View {
  let maxHeight: CGFloat
  let scrollable: Bool
  @ViewBuilder let content: () -> Content
  @Namespace private var space
  @State private var measured: CGFloat?
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  var body: some View {
    if !scrollable {
      content()
        .frame(maxHeight: maxHeight)
        .transformPreference(BloomScrollOffsetKey.self) { $0 = 0 }
        .bloomBottomToolbarSilenced()
    } else if #available(macOS 13.3, iOS 16.4, *) {
      scroll.scrollBounceBehavior(.basedOnSize, axes: .vertical)
    } else {
      scroll
    }
  }

  private var scroll: some View {
    SwiftUI.ScrollView(.vertical) {
      SheetBodyLayout(available: maxHeight) { content() }
        .background {
          GeometryReader { proxy in
            SwiftUI.Color.clear
              .preference(key: SheetScrolled.self, value: proxy.frame(in: .named(space)).minY < -0.5)
              .onAppear { measured = proxy.size.height }
              .onChange(of: proxy.size.height) { _, next in
                withAnimation(reduceMotion ? nil : BloomMotion.expand) { measured = next }
              }
          }
        }
        .backgroundPreferenceValue(BloomScrollOffsetKey.self) { y in
          SwiftUI.Color.clear.preference(key: SheetScrolled.self, value: y > 0.5)
        }
        .transformPreference(BloomScrollOffsetKey.self) { $0 = 0 }
        // A screen in the sheet is the sheet's: it asks nothing of the app's bottom toolbar.
        .bloomBottomToolbarSilenced()
    }
    .coordinateSpace(name: space)
    .frame(height: min(measured ?? maxHeight, maxHeight))
  }
}

private struct SheetMatchedCard: ViewModifier {
  let enabled: Bool
  let namespace: Namespace.ID
  let identity: BloomSheetGlassIdentity?
  @ViewBuilder func body(content: Content) -> some View {
    if enabled, let identity {
      content
        .matchedGeometryEffect(id: SourcePaintID(id: identity.id), in: identity.namespace, properties: .position)
        .matchedGeometryEffect(id: "card", in: namespace)
    } else { content }
  }
}

private struct SourceDecorationVisible: EnvironmentKey { static let defaultValue = true }
extension EnvironmentValues {
  var bloomSourceDecorationVisible: Bool {
    get { self[SourceDecorationVisible.self] }
    set { self[SourceDecorationVisible.self] = newValue }
  }
}

// Keep the decoration alive through the native transfer. Once the source is fully
// transparent its button can stop drawing effects without unmounting its label or state.
private struct SheetPaintFade: AnimatableModifier {
  nonisolated var opacity: Double
  nonisolated var animatableData: Double {
    get { opacity }
    set { opacity = newValue }
  }
  func body(content: Content) -> some View {
    content.opacity(opacity)
      .transformEnvironment(\.bloomSourceDecorationVisible) { visible in visible = visible && opacity > 0 }
  }
}

private struct SheetSourcePaint: ViewModifier {
  let identity: BloomSheetGlassIdentity?
  @Environment(\.presentedSheetSources) private var active
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @ViewBuilder func body(content: Content) -> some View {
    if let identity {
      let handedOff = active.contains(identity)
      content
        .modifier(SheetPaintFade(opacity: handedOff ? 0 : 1))
        .matchedGeometryEffect(id: SourcePaintID(id: identity.id), in: identity.namespace,
          properties: handedOff && !reduceMotion ? .position : [], isSource: false)
        .animation(reduceMotion ? nil : BloomMotion.sheetFade, value: handedOff)
        .allowsHitTesting(!handedOff)
        .accessibilityHidden(handedOff)
    } else { content }
  }
}

extension View {
  /// Publishes the bounds of the authored control without adding a hit target or a second copy.
  public func bloomGlassID(_ id: String, _ namespace: Namespace.ID) -> some View {
    let identity = BloomSheetGlassIdentity(id, in: namespace)
    return modifier(SheetSourcePaint(identity: identity))
      .transformAnchorPreference(key: NestedSheets.self, value: .bounds) { requests, anchor in
        requests.sources[identity] = anchor
      }
  }
}

extension View {
  /// Dialogs use the same scene, material, accessibility and dismissal path as detached sheets.
  func bloomDialogSheet<Content: View>(
    isPresented: Binding<Bool>, presentation: DialogPresentation, detached: Bool,
    showDragIndicator: Bool, label: String?, onDismissed: @escaping @MainActor () -> Void,
    @ViewBuilder content: @escaping () -> Content
  ) -> some View {
    modifier(DetachedSheet(isPresented: isPresented, radius: BloomDialogMetrics.radius, maxWidth: BloomSheetMetrics.maxWidth,
      material: .glass(.overlay), detached: detached, showDragIndicator: showDragIndicator, label: label,
      glassIdentity: nil, glassTransition: nil, dialog: presentation, onDismissed: onDismissed, sheet: content))
  }

  /// The standalone scene owns every sheet's viewport, including one requested by a tiny label.
  /// Embedded islands that present from a native full-screen cover can use the modifier directly.
  public func bloomSheetHost() -> some View {
    environment(\.inDetachedSheet, true)
      .frame(maxWidth: .infinity, maxHeight: .infinity)
      .modifier(SheetPresentations())
  }

  /// Presents `content` as Bloom's detached sheet while `isPresented` (a menu, a select, a
  /// sheet route). Applied at the root of what it covers (the navigation does).
  @ViewBuilder public func bloomDetachedSheet<Content: View>(
    isPresented: Binding<Bool>, radius: Double = BloomSheetMetrics.radius, maxWidth: Double = BloomSheetMetrics.maxWidth,
    material: Tokens.SheetMaterial = .surface, detached: Bool = true,
    showDragIndicator: Bool = true, handleOnly: Bool = false, label: String? = nil,
    glassIdentity: BloomSheetGlassIdentity? = nil, glassTransition: Tokens.GlassTransition? = nil,
    fullScreen: Bool = false, detents: [BloomPresentationDetent] = [], detentSelection: Binding<BloomPresentationDetent>? = nil,
    bleed: Bool = false, scrollable: Bool = true, background: BloomColor? = nil, backdrop: BloomColor? = nil,
    related: Bool = false, beside: Bool = false, onDismissed: (@MainActor () -> Void)? = nil,
    @ViewBuilder content: @escaping () -> Content
  ) -> some View {
    // A fixed matched sheet can use the existing scene layer and its real source.
    // A draggable choice of heights still belongs to SwiftUI's detent coordinator.
    let fraction = detents.count == 1 && detents.first?.kind == "fraction" && detentSelection == nil &&
      (backdrop != nil || glassIdentity != nil) ? detents.first?.value : nil
    let fill: BloomMaterial = background.map { .solid($0.role) } ?? (material == .flat ? .solid(.background) : .glass(.overlay))
    let presenter = { (open: Binding<Bool>, gone: (@MainActor () -> Void)?) in
      BloomSheetChoice(
        fullScreen: fullScreen, isPresented: open, label: label, onDismissed: gone, content: content,
        resting: BloomSheetResting(detents: fraction == nil ? detents : [], selection: detentSelection, radius: radius,
          material: fill, showDragIndicator: showDragIndicator, bleed: bleed),
        detached: modifier(DetachedSheet(isPresented: open, radius: radius, maxWidth: maxWidth, material: fill,
          detached: detached, showDragIndicator: showDragIndicator, handleOnly: handleOnly, label: label,
          glassIdentity: glassIdentity, glassTransition: glassTransition, dialog: nil,
          bleed: bleed, scrollable: scrollable, backdrop: backdrop, fraction: fraction, onDismissed: gone, sheet: content)),
        base: self
      )
    }
    if (related || beside) && !fullScreen {
      RelatedSheet(isPresented: isPresented, beside: beside, label: label, onDismissed: onDismissed, presenter: presenter, detail: content)
    } else {
      presenter(isPresented, onDismissed)
    }
  }
}

/// Keep the opener at one site. A narrow column can share its height, but a
/// detail requested beside it keeps its sheet until both columns can fit.
private struct RelatedSheet<Presenter: View, Detail: View>: View {
  @Binding var isPresented: Bool
  let beside: Bool
  let label: String?
  let onDismissed: (@MainActor () -> Void)?
  let presenter: (Binding<Bool>, (@MainActor () -> Void)?) -> Presenter
  let detail: () -> Detail
  @State private var exit = SheetExit()
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @Environment(\.bloomDeckGap) private var gap
  @Environment(\.bloomDeckRadius) private var radius
  @Environment(\.layoutDirection) private var direction

  var body: some View {
    GeometryReader { frame in
      let wide = Viewport.shared.wide || frame.size.width >= 1024
      let available = frame.size.width - CGFloat(gap) - 480
      let split = wide && !Viewport.shared.tv && frame.size.height >= 512 && (!beside || available >= 320)
      let sideWidth = beside ? max(320, min(440, available, frame.size.width * 0.38)) : nil
      let layout = beside
        ? AnyLayout(HStackLayout(spacing: CGFloat(gap)))
        : AnyLayout(VStackLayout(spacing: CGFloat(gap)))
      let shown = isPresented && split
      let open = $isPresented
      let modal = Binding(get: { !split && open.wrappedValue }, set: { if !split { open.wrappedValue = $0 } })
      layout {
        presenter(modal, { if !open.wrappedValue { onDismissed?() } })
          .environment(\.layoutDirection, direction)
          .frame(maxWidth: .infinity, maxHeight: .infinity)
          .clipShape(RoundedRectangle(cornerRadius: shown ? CGFloat(radius) : 0, style: .continuous))
        if shown {
          DeckPart { detail() }
            .environment(\.layoutDirection, direction)
            .frame(width: sideWidth)
            .environment(\.bloomSheetDismiss, { open.wrappedValue = false })
            .accessibilityLabel(label ?? "")
            .transition(.move(edge: beside ? .trailing : .bottom))
        }
      }
      .environment(\.layoutDirection, beside ? .leftToRight : direction)
      .frame(width: frame.size.width, height: frame.size.height)
      .clipped()
      .onAppear { exit.appeared(presented: shown) }
      .transaction { exit.observe(&$0, presented: shown, then: isPresented ? nil : onDismissed) }
      .animation(reduceMotion ? nil : BloomMotion.expand, value: shown)
    }
  }
}

extension BloomPresentationDetent {
  /// SwiftUI's detent of the same height (`.large` for a kind it does not know).
  public var native: SwiftUI.PresentationDetent {
    switch kind {
    case "medium": .medium
    case "fraction": .fraction(CGFloat(value))
    case "height": .height(CGFloat(value))
    default: .large
    }
  }
}

/// A sheet's resting heights (`.presentationDetents`) and how its native sheet is drawn: its corner, its fill, its grabber.
struct BloomSheetResting {
  let detents: [BloomPresentationDetent]
  let selection: Binding<BloomPresentationDetent>?
  let radius: Double
  let material: BloomMaterial
  let showDragIndicator: Bool
  var bleed = false

  /// The selection seen as SwiftUI's detent, both ways: a native detent written back as the one of the list it is.
  var nativeSelection: Binding<SwiftUI.PresentationDetent>? {
    guard let selection else { return nil }
    let detents = detents
    return Binding(
      get: { selection.wrappedValue.native },
      set: { native in
        if let detent = detents.first(where: { $0.native == native }) { selection.wrappedValue = detent }
      }
    )
  }
}

/// `.sizing(.fullScreen)`: the window, edge to edge (SwiftUI's full-screen cover, with its own drag to dismiss where the platform has
/// one). `.presentationDetents`: SwiftUI's own sheet, resting at those heights (its selection both ways), on Bloom's fill, corner and
/// grabber. Any other sheet is Bloom's detached sheet.
private struct BloomSheetChoice<Base: View, Detached: View, Content: View>: View {
  let fullScreen: Bool
  @Binding var isPresented: Bool
  let label: String?
  let onDismissed: (@MainActor () -> Void)?
  let content: () -> Content
  let resting: BloomSheetResting
  let detached: Detached
  let base: Base

  init(
    fullScreen: Bool, isPresented: Binding<Bool>, label: String?, onDismissed: (@MainActor () -> Void)?,
    content: @escaping () -> Content, resting: BloomSheetResting, detached: Detached, base: Base
  ) {
    self.fullScreen = fullScreen
    _isPresented = isPresented
    self.label = label
    self.onDismissed = onDismissed
    self.content = content
    self.resting = resting
    self.detached = detached
    self.base = base
  }

  /// What closes this sheet, for what it draws (`bloomSheetDismiss`).
  private var dismiss: @MainActor () -> Void {
    let presented = $isPresented
    return { presented.wrappedValue = false }
  }

  var body: some View {
    if !fullScreen && !resting.detents.isEmpty {
      // The sheet's own `onDismiss` runs once it has gone.
      base.sheet(isPresented: $isPresented, onDismiss: onDismissed) {
        restingSheet
      }
    } else if fullScreen {
      #if os(iOS)
      // The cover's own `onDismiss` runs once it has gone. While it is up (the stories viewer) the app's bottom toolbar goes.
      base.fullScreenCover(isPresented: $isPresented, onDismiss: onDismissed) {
        content().ignoresSafeArea().accessibilityLabel(label ?? "").environment(\.bloomSheetDismiss, dismiss)
      }
      .bloomCoversBottomToolbar(isPresented)
      #else
      base.sheet(isPresented: $isPresented, onDismiss: onDismissed) {
        content().accessibilityLabel(label ?? "").environment(\.bloomSheetDismiss, dismiss)
      }
      .bloomCoversBottomToolbar(isPresented)
      #endif
    } else {
      detached
    }
  }

  @ViewBuilder private var restingSheet: some View {
    let detents = Set(resting.detents.map(\.native))
    let sheet = SwiftUI.VStack(spacing: 0) { content() }
      .environment(\.bloomSheetDismiss, dismiss)
      .padding(resting.bleed ? 0 : CGFloat(BloomSheetMetrics.padding))
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
      .bloomSheetHost()
      .accessibilityLabel(label ?? "")
      .presentationDragIndicator(resting.showDragIndicator ? .visible : .hidden)
      .presentationCornerRadius(CGFloat(resting.radius))
      .presentationBackground { SwiftUI.Color.clear.bloomMaterial(resting.material, in: Rectangle()) }
    if let selection = resting.nativeSelection {
      sheet.presentationDetents(detents, selection: selection)
    } else {
      sheet.presentationDetents(detents)
    }
  }
}
#endif
