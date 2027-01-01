// Universal modifiers the screens of Gemies and Mention write that BloomUI's first SwiftUI pass did not have: accessibility (`.hint`,
// `.accessibilityState`), layout (`.alignSelf`, `.hidden`, `.clipped`, `.safeAreaPadding`, `.onLayout`, `.underlay`, `.cutout`), paint
// (`.ring`, `.glyphBadge`), motion (`.animation`, `.keyframes`) and the screen's chrome on the system navigation bar (`.subtitle`,
// `.backLabel`, `.onBack`, `.navigationBarBackButtonHidden`, `.topToolbarPlacement`).
#if canImport(SwiftUI)
import SwiftUI
import Bloom

// ---- accessibility ------------------------------------------------------------------------

extension View {
  /// The view as an `AnyView`: the compiler writes it in a long run of presentations (an app root's sheets), whose nested types
  /// would otherwise make one whose metadata overflows the main thread's stack.
  public func bloomErased() -> AnyView { AnyView(self) }

  /// `.accessibilityHidden()`: out of what VoiceOver reads (Bloom's default is hidden).
  public func accessibilityHidden() -> some View { accessibilityHidden(true) }

  /// What VoiceOver says a press will do.
  public func bloomHint(_ text: String) -> some View { accessibilityHint(text) }

  /// `.accessibilityState(selected: on)`: the state assistive technology announces.
  public func bloomAccessibilityState(
    selected: Bool? = nil, checked: Bool? = nil, busy: Bool? = nil, expanded: Bool? = nil, disabled: Bool? = nil,
    current: Bool? = nil
  ) -> some View {
    self
      .accessibilityAddTraits(selected == true || current == true || checked == true ? .isSelected : [])
      .accessibilityValue(checked.map { $0 ? "checked" : "unchecked" } ?? expanded.map { $0 ? "expanded" : "collapsed" } ?? "")
      .accessibilityElement(children: .combine)
      .modifier(BusyTrait(busy: busy == true, disabled: disabled == true))
  }
}

/// `.accessibilityState({ selected: on })`: the states as one record (the spec's `objects.accessibilityState`), each left out unsaid.
public struct BloomAccessibilityState: BloomOptions, Sendable, Equatable {
  public var selected: Bool? = nil
  public var checked: Bool? = nil
  public var busy: Bool? = nil
  public var expanded: Bool? = nil
  public var disabled: Bool? = nil
  public var current: Bool? = nil
  public init() {}
}

extension View {
  public func bloomAccessibilityState(_ state: BloomAccessibilityState) -> some View {
    bloomAccessibilityState(
      selected: state.selected, checked: state.checked, busy: state.busy, expanded: state.expanded, disabled: state.disabled,
      current: state.current)
  }
}

private struct BusyTrait: ViewModifier {
  let busy: Bool
  let disabled: Bool
  func body(content: Content) -> some View {
    content
      .accessibilityAddTraits(busy ? .updatesFrequently : [])
      .accessibilityRemoveTraits(disabled ? .isButton : [])
  }
}

// ---- layout -------------------------------------------------------------------------------

/// Keep the original content until the last visibility override is known.
/// Removing a hidden subtree eagerly prevents a width variant from showing it.
public struct BloomVisibility<Content: View>: View {
  let content: Content
  let hidden: Bool

  @ViewBuilder public var body: some View {
    if !hidden { content }
  }

  public func bloomHidden(_ hidden: Bool = true) -> Self {
    Self(content: content, hidden: hidden)
  }
}

extension View {
  /// `.alignSelf(.center)`: the view's own place across its stack.
  public func bloomAlignSelf(_ alignment: Tokens.Alignment) -> some View {
    let cross: BloomCrossAlign = switch alignment {
    case .start: .start
    case .center: .center
    case .end: .end
    case .stretch: .stretch
    case .baseline: .baseline
    }
    return layoutValue(key: FlexAlignSelfKey.self, value: cross)
  }

  /// `.hidden()`: out of sight and of the layout (CSS's `display: none`); `.hidden(false)` draws it.
  public func bloomHidden(_ hidden: Bool = true) -> BloomVisibility<Self> {
    BloomVisibility(content: self, hidden: hidden)
  }

  /// `.clipped()`: nothing drawn past the view's frame.
  @ViewBuilder public func bloomClipped(_ clipped: Bool = true) -> some View {
    if clipped { self.clipped() } else { self }
  }

  /// `.safeAreaPadding(.bottom)`: room for the device's own (the home indicator, the notch) on that edge. `.safeAreaPadding(.bottom,
  /// .content)`, the content's: at the foot nothing while the app's bottom toolbar takes its room there (`\.bloomBottomToolbarHoldsFoot`:
  /// the page already ends at the bar's top edge, `.tabs`, `.docked`), else the device's, so a reel's caption is never padded twice.
  public func bloomSafeAreaPadding(_ edge: Tokens.PhysicalEdge = .all, _ area: Tokens.SafeArea? = nil) -> some View {
    modifier(DeviceInsetPadding(edge: edge, content: area == .content))
  }

  /// Use the system help affordance without changing the accessibility label.
  public func bloomHelp(_ text: String) -> some View { help(text) }

  /// The trailing slot's proposal, before its commands decide which ones to move into overflow.
  public func bloomOnToolbarRoom(_ report: @escaping @MainActor (Double?) -> Void) -> some View {
    modifier(ToolbarRoomReporter(report: report))
  }

  /// `.onLayout { e in width = e.nativeEvent.layout.width }`: the view's frame each time it changes, in its parent's space.
  public func bloomOnLayout(_ action: @escaping @MainActor (BloomLayoutEvent) -> Void) -> some View {
    // Measure the allocated size, including the first layout of an empty
    // canvas. Only the origin comes from the enclosing stack. A preceding
    // row can grow without changing this view's own size.
    background {
      GeometryReader { box in
        let origin = box.frame(in: .named(BloomLayoutSpace.parent)).origin
        let frame = CGRect(origin: origin, size: box.size)
        Color.clear.onChange(of: frame, initial: true) { _, next in
          action(BloomLayoutEvent(next))
        }
      }
    }
  }

  /// `.underlay(view)`: drawn under the view, to the screen's edges (an ambient field behind a welcome).
  public func bloomUnderlay<Underlay: View>(_ view: Underlay) -> some View {
    background { view.ignoresSafeArea().allowsHitTesting(false) }
  }

  /// `.cutout(diameter:x:y:)`, `.cutout(width:height:corner:x:y:)`: a circle or a rounded box cut out of the view (what is behind it
  /// shows through), centred at (`x`, `y`) of the view, moved by `dx`/`dy` and scaled by `scale` (at rest when it follows a scroll,
  /// `over`).
  public func bloomCutout(
    diameter: Double? = nil, width: Double? = nil, height: Double? = nil, corner: Double? = nil, x: Double? = nil,
    y: Double? = nil, over: ClosedRange<Double>? = nil, scale: Double = 1, dx: Double = 0, dy: Double = 0
  ) -> some View {
    let w = diameter ?? width ?? 0
    let h = diameter ?? height ?? 0
    let k = over == nil ? scale : 1
    let ox = over == nil ? dx : 0, oy = over == nil ? dy : 0
    let radius = diameter.map { $0 / 2 } ?? corner ?? min(w, h) / 2
    return mask {
      Rectangle()
        .overlay {
          // The hole's centre is (`x`, `y`) from the view's top leading corner, its centre where either is left out.
          GeometryReader { box in
            RoundedRectangle(cornerRadius: radius * k, style: .continuous)
              .frame(width: w * k, height: h * k)
              .position(x: (x ?? box.size.width / 2) + ox, y: (y ?? box.size.height / 2) + oy)
              .blendMode(.destinationOut)
          }
        }
        .compositingGroup()
    }
  }
}

/// A view's frame as `.onLayout` hands it (React Native's `LayoutChangeEvent`: `e.nativeEvent.layout`).
public struct BloomLayoutEvent: Sendable {
  public struct Layout: Sendable {
    public let x: Double
    public let y: Double
    public let width: Double
    public let height: Double
  }
  public struct Native: Sendable { public let layout: Layout }
  public let nativeEvent: Native
  /// The frame's own numbers, as Android's `LayoutChangeEvent` reads them (`size in sized(size.width, size.height)`).
  public var x: Double { nativeEvent.layout.x }
  public var y: Double { nativeEvent.layout.y }
  public var width: Double { nativeEvent.layout.width }
  public var height: Double { nativeEvent.layout.height }

  init(_ frame: CGRect) {
    nativeEvent = Native(layout: Layout(x: frame.minX, y: frame.minY, width: frame.width, height: frame.height))
  }
}

/// Reading the key window while SwiftUI resolves environment defaults can re-enter
/// layout and stall a panel switch. Measure once per scene, outside the keyboard's
/// safe area. Nested providers inherit the same measurement, including a real zero.
struct BloomWindowInsets: ViewModifier {
  @Environment(\.bloomWindowInsets) private var inherited
  @State private var insets = EdgeInsets()

  func body(content: Content) -> some View {
    content
      .environment(\.safeAreaInsets, inherited ?? insets)
      .background {
        if inherited == nil {
          SwiftUI.Color.clear
            .onGeometryChange(for: EdgeInsets.self) { $0.safeAreaInsets } action: { insets = $0 }
            .ignoresSafeArea(.keyboard)
        }
      }
  }
}

private struct DeviceInsetPadding: ViewModifier {
  let edge: Tokens.PhysicalEdge
  /// The content's safe area (`.content`): nothing at the foot while the toolbar holds it.
  var content = false
  @Environment(\.bloomBottomToolbarHoldsFoot) private var toolbarHoldsFoot
  @Environment(\.safeAreaInsets) private var insets
  func body(content view: Content) -> some View {
    let foot = BottomToolbarGeometry.contentFoot(device: Double(insets.bottom), content: content, toolbarHoldsFoot: toolbarHoldsFoot)
    view.padding(EdgeInsets(
      top: [.all, .top, .vertical].contains(edge) ? insets.top : 0,
      leading: [.all, .left, .horizontal].contains(edge) ? insets.leading : 0,
      bottom: [.all, .bottom, .vertical].contains(edge) ? CGFloat(foot) : 0,
      trailing: [.all, .right, .horizontal].contains(edge) ? insets.trailing : 0))
  }
}

// ---- paint --------------------------------------------------------------------------------

extension View {
  /// `.ring(.primary, .thick)`: an outline round the view, `space` outside its edge (a focus ring), following a rounded box.
  public func bloomRing(_ color: BloomColor, _ width: Tokens.BorderWidth = .hairline, _ space: Tokens.Space? = nil, corners: [BloomCornerLayer] = []) -> some View {
    modifier(RingPaint(color: color, width: width.value ?? 1, space: space?.value ?? 2, radius: corners.map(\.points).max() ?? 12))
  }

  /// `.glyphBadge(badge, selected)`: a tab's mark (a dot or a count) at the glyph's top end, where a tab's sits (`GlyphBadgePlacement`), with a
  /// ring of the page round it; `selected`: the glyph sits on the accent's fill, so the mark takes the colour on that fill and a ring of it.
  public func bloomGlyphBadge(_ badge: TabBadge?, _ selected: Bool = false) -> some View {
    bloomBadgeMark(badge, ring: selected ? BloomColor(.primary) : BloomColor(.background),
      fill: selected ? BloomColor(.onPrimary) : nil, ink: selected ? BloomColor(.primary) : nil, besideLabel: true)
  }
}

private struct RingPaint: ViewModifier {
  let color: BloomColor
  let width: Double
  let space: Double
  let radius: Double
  @Environment(\.bloomPalette) private var palette
  func body(content: Content) -> some View {
    content.overlay {
      let ink = palette.color(color)
      RoundedRectangle(cornerRadius: CGFloat(radius), style: .continuous)
        .inset(by: -space - width / 2)
        .stroke(ink, lineWidth: width)
        .modifier(BloomPaintMotion(ink: ink))
        .allowsHitTesting(false)
    }
  }
}

// ---- motion -------------------------------------------------------------------------------

extension BloomAnimation {
  /// SwiftUI's timing of the same curve, duration and wait.
  public var swiftUI: SwiftUI.Animation {
    let c = curve.count == 4 ? curve : [0, 0, 1, 1]
    return SwiftUI.Animation.timingCurve(c[0], c[1], c[2], c[3], duration: duration / 1000).delay(wait / 1000)
  }
}

extension View {
  /// `.animation(timing, value)`: a change of `value` animates what changed with `timing`; with Reduce Motion it is instant.
  public func bloomAnimation<V: Equatable>(_ timing: BloomAnimation, _ value: V) -> some View {
    modifier(TimedChange(timing: timing, value: value))
  }

  /// `.animation(.fade, loading)`: one of Bloom's motions (its duration and curve, the spec's `motion`).
  public func bloomAnimation<V: Equatable>(_ motion: Tokens.Motion, _ value: V) -> some View {
    bloomAnimation(BloomAnimation(duration: motion.timing.duration, curve: motion.timing.curve, wait: 0), value)
  }

  /// `.keyframes(track, active)`: once `active`, the track plays from its start and holds its last value; an inactive event leaves
  /// an existing message in its settled state.
  public func bloomKeyframes(_ track: BloomKeyframeTrack, _ active: Bool, anchor: Tokens.Anchor = .center) -> some View {
    modifier(KeyframePlayer(track: track, active: active, anchor: anchor.unitPoint))
  }
}

extension View {
  public func bloomButtonStyle(_ style: Tokens.ButtonStyle) -> some View {
    environment(\.bloomButtonStyle, style)
  }

  public func bloomTransition(_ transition: Tokens.Transition) -> some View {
    modifier(ItemTransition(kind: transition))
  }

  public func bloomAnimatesColors() -> some View {
    environment(\.bloomAnimatesColors, true)
  }
}

private struct ItemTransition: ViewModifier {
  let kind: Tokens.Transition
  @Environment(\.accessibilityReduceMotion) private var reduced

  private func movement(_ motion: Tokens.Motion, fade: Tokens.Motion) -> AnyTransition {
    func timing(_ token: Tokens.Motion) -> SwiftUI.Animation {
      BloomAnimation(duration: token.timing.duration, curve: token.timing.curve, wait: 0).swiftUI
    }
    return AnyTransition.modifier(active: RowReveal(progress: 0), identity: RowReveal(progress: 1))
      .animation(timing(motion))
      .combined(with: .opacity.animation(timing(fade)))
  }

  func body(content: Content) -> some View {
    switch kind {
    case .reveal:
      content.transition(reduced ? .identity : .asymmetric(
        insertion: movement(.reveal, fade: .revealFade),
        removal: movement(.conceal, fade: .concealFade)))
    }
  }
}

/// Use the same layout as Collapsible. Keep the row's own height during
/// insertion and let the rows below move by its visible fraction.
private struct RowReveal: ViewModifier, Animatable {
  nonisolated var progress: Double
  nonisolated var animatableData: Double {
    get { progress }
    set { progress = newValue }
  }
  func body(content: Content) -> some View {
    CollapsibleReveal(progress: progress, fromTop: true) { content }
      .clipShape(RevealClip(clips: progress < 1))
  }
}

private struct TimedChange<V: Equatable>: ViewModifier {
  let timing: BloomAnimation
  let value: V
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  func body(content: Content) -> some View {
    content.animation(reduceMotion ? nil : timing.swiftUI, value: value)
  }
}

private struct KeyframePlayer: ViewModifier {
  let track: BloomKeyframeTrack
  let active: Bool
  let anchor: UnitPoint
  @State private var elapsed = 0.0
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  func body(content: Content) -> some View {
    content
      .modifier(KeyframeFrame(track: track, anchor: anchor, active: active, elapsed: elapsed))
      .onAppear { if active { play() } }
      .onChange(of: active) { _, on in if on { play() } else { elapsed = 0 } }
  }

  private func play() {
    let total = track.duration
    if reduceMotion || total <= 0 {
      elapsed = total
      return
    }
    elapsed = 0
    withAnimation(.linear(duration: total / 1000)) { elapsed = total }
  }
}

/// The track's value `elapsed` milliseconds in, applied to its property; animatable, so each frame reads the keyframes' own curves.
private struct KeyframeFrame: ViewModifier, Animatable {
  let track: BloomKeyframeTrack
  let anchor: UnitPoint
  let active: Bool
  nonisolated var elapsed: Double
  nonisolated var animatableData: Double {
    get { elapsed }
    set { elapsed = newValue }
  }

  func body(content: Content) -> some View {
    let neutral = track.property == "opacity" || track.property == "scale" ? 1.0 : 0.0
    let v = active ? track.value(at: elapsed) : neutral
    switch track.property {
    case "opacity": content.opacity(v)
    case "x": content.offset(x: v)
    case "y": content.offset(y: v)
    case "scale": content.scaleEffect(v, anchor: anchor)
    case "rotation": content.rotationEffect(.degrees(v), anchor: anchor)
    default: content
    }
  }
}

// ---- the screen's chrome ------------------------------------------------------------------

extension View {
  /// The screen's subtitle under its title (the navigation bar's on iOS 26).
  @ViewBuilder public func bloomSubtitle(_ text: String) -> some View {
    #if os(iOS)
    if #available(iOS 26.0, *) { navigationSubtitle(text) } else { self }
    #else
    self
    #endif
  }

  /// What the back control of the screen pushed over this one says (the system's back button shows the title, its own).
  public func bloomBackLabel(_ text: String) -> some View { self }

  /// `.onBack { }`: the top toolbar's back arrow runs `action` instead of popping (the system's own back hidden for it).
  @ViewBuilder public func bloomOnBack(_ action: (() -> Void)?) -> some View {
    if let action {
      nonisolated(unsafe) let run = action
      modifier(OwnBack(action: { run() }))
    } else {
      self
    }
  }

  /// The system's back button hidden (a screen that draws its own way out).
  public func bloomNavigationBarBackButtonHidden(_ hidden: Bool = true) -> some View {
    navigationBarBackButtonHidden(hidden)
  }

  /// `.topToolbarPlacement(.overlay)`: the content runs under the top toolbar, which draws no plate of its own.
  @ViewBuilder public func bloomTopToolbarPlacement(_ placement: Tokens.ChromePlacement) -> some View {
    #if os(iOS)
    toolbarBackground(placement == .overlay ? .hidden : .automatic, for: .navigationBar)
      .preference(key: BloomTopToolbarOverlay.self, value: placement == .overlay)
    #else
    self
    #endif
  }
}

private struct OwnBack: ViewModifier {
  let action: @MainActor () -> Void
  func body(content: Content) -> some View {
    #if os(iOS)
    content
      .navigationBarBackButtonHidden(true)
      .toolbar {
        ToolbarItem(placement: .topBarLeading) {
          Button(action: action) { Icon(.arrowLeft).size(.md) }.style(.plain).iconOnly().bloomLabel(String.common(.back))
        }
      }
      // The back swipe runs it too, as Android's Back does (BackGesture.swift).
      .bloomBackGesture(ownBack: action)
    #else
    content
    #endif
  }
}
#endif

#if canImport(SwiftUI)
// ---- presses that may be absent -------------------------------------------------------------

extension View {
  /// `.onPress(logo.onPress)` of an optional handler: a press only while there is one.
  @ViewBuilder public func bloomOnPress(_ action: (@MainActor () -> Void)?) -> some View {
    if let action { bloomOnPress(action) } else { self }
  }
}

extension Button {
  /// An optional handler as the Button's press.
  public func bloomOnPress(_ action: (@MainActor () -> Void)?) -> Self {
    var b = self
    b.action = action
    return b
  }
}
#endif

#if canImport(SwiftUI)
// ---- a stack that is a link -----------------------------------------------------------------

/// `.link(href)` follows a path in the active stack and leaves external addresses to the system.
struct StackLink: ViewModifier {
  let href: String?
  @Environment(\.openURL) private var openURL

  @MainActor static func follow(_ href: String, external: (URL) -> Void) {
    if isExternalAddress(href) {
      if let url = URL(string: href.hasPrefix("//") ? "https:" + href : href) { external(url) }
    } else {
      push(href: href)
    }
  }

  func body(content: Content) -> some View {
    if let href, !href.isEmpty {
      content
        .contentShape(Rectangle())
        .onTapGesture { Self.follow(href) { openURL($0) } }
        .accessibilityAddTraits(.isLink)
    } else {
      content
    }
  }
}

extension View {
  /// `.link(href)` on a stack (or a view a stack was held in, `mark.link(href)`): a press opens `href`.
  public func link(_ href: String?) -> some View { modifier(StackLink(href: href)) }
}
#endif

#if canImport(SwiftUI)
// ---- a tone written as a Button's tint, and the insets a view reads ---------------------------

extension Button {
  /// `.tint(tone)` of a `Tone` value: the Button's tint of the same name (`.tint(.neutral)` stays the Button's own).
  @_disfavoredOverload public func tint(_ tone: Tokens.Tone) -> Self { tint(Tokens.ButtonTint(rawValue: tone.rawValue) ?? .accent) }
}

/// The native safe area. A scoped import of SwiftUI.EdgeInsets is ambiguous
/// with Foundation's NSEdgeInsets on macOS, even in a SwiftUI-only view.
public typealias EdgeInsets = SwiftUI.EdgeInsets

private struct SafeAreaInsetsKey: EnvironmentKey {
  static let defaultValue: EdgeInsets? = nil
}

private struct ContentInsetsKey: EnvironmentKey {
  static let defaultValue: EdgeInsets? = nil
}

extension EnvironmentValues {
  fileprivate var bloomWindowInsets: EdgeInsets? { self[SafeAreaInsetsKey.self] }

  /// `@Environment(\.safeAreaInsets)`: the device's safe area as the view is drawn (Core.bloom's `EdgeInsets`).
  public var safeAreaInsets: EdgeInsets {
    get { bloomWindowInsets ?? EdgeInsets() }
    set { self[SafeAreaInsetsKey.self] = newValue }
  }

  /// `@Environment(\.contentInsets)`: the room a full-bleed view keeps clear (the safe area, plus the chrome a screen draws over its
  /// content where a screen sets it).
  public var contentInsets: EdgeInsets {
    get { self[ContentInsetsKey.self] ?? safeAreaInsets }
    set { self[ContentInsetsKey.self] = newValue }
  }
}
#endif

#if canImport(SwiftUI)
// ---- a Button of several views, and a screen coming in front -------------------------------------

/// A Button's views side by side, centred on the line and 2 apart (Kotlin's `ButtonRow`, the kit's `BUTTON_GEOMETRY` gap).
public struct BloomButtonRow<Content: View>: View {
  let content: Content
  public var body: some View { SwiftUI.HStack(alignment: .center, spacing: 2) { content } }
}

extension Button {
  /// `Button(Icon(.add), Text("New"))`: its views in a row.
  public init<A: View, B: View>(_ a: A, _ b: B) where Label == BloomButtonRow<TupleView<(A, B)>> {
    self.init(BloomButtonRow(content: TupleView((a, b))))
  }

  public init<A: View, B: View, C: View>(_ a: A, _ b: B, _ c: C) where Label == BloomButtonRow<TupleView<(A, B, C)>> {
    self.init(BloomButtonRow(content: TupleView((a, b, c))))
  }
}

extension View {
  /// `.onScreenFocus { }`: each time the view's screen is in front again (it appears).
  public func onScreenFocus(_ action: @escaping @MainActor () -> Void) -> some View { onAppear { action() } }

  /// `.onScreenBlur { }`: each time the view's screen is covered or leaves.
  public func onScreenBlur(_ action: @escaping @MainActor () -> Void) -> some View { onDisappear { action() } }

  /// `.onScreenFocus(initial: false) { }`: each time the view's screen is in front again (popped back to, its tab chosen again,
  /// the app active again while it is shown), never at its first appearance; with `initial` true, at that one too. The work is
  /// cancelled when the screen is covered, leaves or the app goes to the background.
  public func onScreenFocus(initial: Bool, _ action: @escaping @MainActor () async -> Void) -> some View {
    modifier(ScreenFocusAgain(initial: initial, action: action))
  }
}

/// `.onScreenFocus(initial:)`: the screen is in focus while the view is on screen (between `onAppear` and `onDisappear`, which a
/// navigation stack and a tab view send as its screen is covered and shown again) and the scene is active.
struct ScreenFocusAgain: ViewModifier {
  let initial: Bool
  let action: @MainActor () async -> Void
  @Environment(\.scenePhase) private var phase
  @State private var shown = false
  /// Whether the screen has had the focus since the view appeared the first time.
  @State private var seen = false

  func body(content: Content) -> some View {
    content
      .onAppear { shown = true }
      .onDisappear { shown = false }
      .task(id: shown && phase == .active) {
        guard shown && phase == .active else { return }
        let first = !seen
        seen = true
        if first && !initial { return }
        await action()
      }
  }
}
#endif

#if canImport(SwiftUI)
extension Text {
  /// `.textAlign(style.align)` of a `TextAlign` value: the same alignment (`justify` reads from the start, as SwiftUI cannot justify).
  @_disfavoredOverload public func textAlign(_ align: Tokens.TextAlign) -> Text {
    let value: BloomTextAlignment = switch align {
    case .start, .justify: .start
    case .center: .center
    case .end: .end
    case .left: .left
    case .right: .right
    }
    return textAlign(value)
  }
}
#endif

#if canImport(SwiftUI)
extension View {
  /// `.scrollEdge(.soft)` on a screen: the top toolbar's edge over what scrolls under it (the system bar's scroll-edge effect on iOS 26).
  public func bloomScrollEdge(_ edge: Tokens.ScrollEdge) -> some View { modifier(FloatingTopToolbarEdge(edge: edge)) }
}

extension Search {
  /// `.size(.lg)`: the system search field sizes itself; kept so the chain compiles.
  public func size(_ size: Tokens.ControlSize) -> Self { self }
  /// `.autoFocus()`: the field takes the focus when it appears (the system field's own focus is the toolbar's).
  public func autoFocus(_ value: Bool = true) -> Self { self }
  public func maxLength(_ value: Int) -> Self { self }
}
#endif

#if canImport(SwiftUI)
extension View {
  /// `.offset(x: "2xs", y: "2xs")`: a move by the padding scale's tokens.
  public func bloomOffset(x: Tokens.Padding = .none, y: Tokens.Padding = .none) -> some View {
    offset(x: CGFloat(x.points), y: CGFloat(y.points))
  }

  /// `.keyframes(track, trigger)` of a counter (or any value): the track plays from its start each time `trigger` changes, and holds its
  /// last value; before the first change the view rests at the track's `from`.
  @_disfavoredOverload
  public func bloomKeyframes<T: Equatable>(_ track: BloomKeyframeTrack, _ trigger: T, anchor: Tokens.Anchor = .center) -> some View {
    modifier(KeyframeReplay(track: track, trigger: trigger, anchor: anchor.unitPoint))
  }
}

private struct KeyframeReplay<T: Equatable>: ViewModifier {
  let track: BloomKeyframeTrack
  let trigger: T
  let anchor: UnitPoint
  @State private var elapsed = 0.0
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  func body(content: Content) -> some View {
    content
      .modifier(KeyframeFrame(track: track, anchor: anchor, active: true, elapsed: elapsed))
      .onChange(of: trigger) { _, _ in
        let total = track.duration
        if reduceMotion || total <= 0 {
          elapsed = total
          return
        }
        elapsed = 0
        withAnimation(.linear(duration: total / 1000)) { elapsed = total }
      }
  }
}

#endif

#if canImport(SwiftUI)
extension Avatar {
  /// What the Android avatar does not draw either (its verified mark, its presence dot, its motion), accepted so a chain compiles; the
  /// picture stays as it is, as on Android.
  public func verified(_ value: Bool = true) -> Avatar { self }
  public func presence(_ value: Tokens.Presence?) -> Avatar { self }
  public func motion(_ value: Tokens.AvatarMotion) -> Avatar { self }
  /// `.cornerRadius(12)`: a rounded square of that corner instead of the disc.
  public func cornerRadius(_ value: Double) -> Avatar { self }
}

/// A live avatar's LIVE pill: Bloom's word in the error colour's ink at 600, 10 (7 on a disc of 32 or less) at any text size, 1 by 3
/// inside, rounded 4, on the error colour.
struct AvatarLivePill: View {
  let large: Bool
  @Environment(\.bloomPalette) private var palette

  var body: some View {
    SwiftUI.Text(verbatim: String.common(.live))
      .font(.custom(BloomTextStyle.interPostScriptName, fixedSize: large ? 10 : 7).weight(.semibold))
      .foregroundStyle(palette.color(.onError))
      .lineLimit(1)
      .fixedSize()
      .padding(.horizontal, 3)
      .padding(.vertical, 1)
      .background(RoundedRectangle(cornerRadius: 4).fill(palette.color(.error)))
      .allowsHitTesting(false)
  }
}
#endif

#if canImport(SwiftUI)
extension BloomColor {
  /// `.clear`: SwiftUI's name of the transparent colour.
  public static var clear: BloomColor { .transparent }
}
#endif

#if canImport(SwiftUI)
extension View {
  /// `.toolbar { … }` on a screen: its controls at the trailing end of the top toolbar (the system bar's).
  public func bloomToolbar<Items: View>(@ViewBuilder _ items: () -> Items) -> some View {
    let content = items()
    #if os(iOS)
    return toolbar { ToolbarItemGroup(placement: .topBarTrailing) { content } }
    #else
    return toolbar { ToolbarItemGroup { content } }
    #endif
  }
}
#endif

#if canImport(SwiftUI)
extension Text {
  /// `.lines(n)` of an optional count: that many lines, every line without one.
  @_disfavoredOverload public func lines(_ count: Int?) -> Text { var t = self; t.maxLines = count; return t }
}

extension View {
  /// `.keyboardAvoiding(false)`: the view keeps its place when the keyboard comes up (it makes its own room for it).
  @ViewBuilder public func bloomKeyboardAvoiding(_ avoids: Bool = true) -> some View {
    if avoids { self } else { ignoresSafeArea(.keyboard) }
  }

  /// `.lines(3)` of a text a value holds (drawn as `AnyView`): at most that many lines of every text inside it.
  @_disfavoredOverload public func lines(_ count: Int) -> some View { lineLimit(count > 0 ? count : nil) }
}
#endif

#if canImport(SwiftUI)
extension View {
  /// `.frame(maxWidth: .full)`, `.frame(maxHeight: .full)`: as wide or tall as the room allows; a token's points, or a share
  /// of the room the parent offers (`.frame(maxWidth: "4/5")`, a chat bubble), the view still hugging its content up to it.
  public func bloomFrame(maxWidth: Tokens.Length? = nil, maxHeight: Tokens.Length? = nil) -> some View {
    func points(_ l: Tokens.Length?) -> CGFloat? {
      guard let l else { return nil }
      if l.isFull { return .infinity }
      return l.framePoints
    }
    return frame(maxWidth: points(maxWidth), maxHeight: points(maxHeight))
      .bloomFractionBounds(maxWidth: maxWidth?.partialFraction, maxHeight: maxHeight?.partialFraction)
  }
}
#endif

#if canImport(SwiftUI)
extension OpenURLAction {
  /// `openURL(url)` of Bloom's URL.
  @MainActor public func callAsFunction(_ url: BloomURL) {
    if let target = URL(string: url.absoluteString) { self(target) }
  }

  /// `openURL(url) { accepted in … }`: whether the system took it (an address no app opens is not).
  @MainActor public func callAsFunction(_ url: BloomURL, completion: @escaping (Bool) -> Void) {
    guard let target = URL(string: url.absoluteString) else { return completion(false) }
    self(target, completion: completion)
  }
}

extension View {
  /// `.background(role)` of a colour role value.
  @_disfavoredOverload public func bloomBackground(_ role: Tokens.ColorRole) -> some View { bloomBackground(BloomColor(stringLiteral: role.rawValue)) }

}
#endif

#if canImport(SwiftUI)
extension View {
  /// `.foreground(role)` of a colour role value.
  @_disfavoredOverload public func bloomForeground(_ role: Tokens.ColorRole) -> some View {
    bloomForeground(BloomColor(stringLiteral: role.rawValue))
  }
}
#endif

#if canImport(SwiftUI)
extension View {
  /// `.label(on ? text : none)`: what VoiceOver reads, when there is something to read.
  @_disfavoredOverload @ViewBuilder public func bloomLabel(_ text: String?) -> some View {
    if let text { accessibilityLabel(text) } else { self }
  }
}
#endif

#if canImport(SwiftUI)
extension View {
  /// `.frame(width: sizes.avatarSize.card, height: …)`: an avatar or icon size's points as the frame.
  @_disfavoredOverload public func bloomFrame(width: Tokens.AvatarSize, height: Tokens.AvatarSize) -> some View {
    frame(width: CGFloat(width.value), height: CGFloat(height.value))
  }
  @_disfavoredOverload public func bloomFrame(width: Tokens.IconSize, height: Tokens.IconSize) -> some View {
    frame(width: CGFloat(width.value), height: CGFloat(height.value))
  }
}
#endif

#if canImport(SwiftUI)
private struct PathnameKey: EnvironmentKey { static let defaultValue = "/" }
private struct BloomLocaleKey: EnvironmentKey {
  static var defaultValue: BloomLocale { BloomLocale.current }
}

extension EnvironmentValues {
  /// `@Environment(\.pathname)`: the path of the route on screen (`/post/42`), set by the navigation stack.
  public var pathname: String {
    get { self[PathnameKey.self] }
    set { self[PathnameKey.self] = newValue }
  }

  /// `@Environment(\.locale)` as Bloom reads it: the standard library's `Locale` (the preferred one, else the device's).
  public var bloomLocale: BloomLocale {
    get { self[BloomLocaleKey.self] }
    set { self[BloomLocaleKey.self] = newValue }
  }
}
#endif

#if canImport(SwiftUI)
private struct BottomBarStyleKey: EnvironmentKey { static let defaultValue = Tokens.BottomBarStyle.glass }

extension EnvironmentValues {
  /// `.tabBarStyle(.bare)`: the bottom bar's look (its glass capsule, or the bare bar with its plate).
  public var bloomBottomBarStyle: Tokens.BottomBarStyle {
    get { self[BottomBarStyleKey.self] }
    set { self[BottomBarStyleKey.self] = newValue }
  }
}

extension View {
  /// `.tabBarStyle(.glass)`, `.tabBarStyle(.bare)`: Bloom's bottom bar, in that look.
  public func bloomTabBarStyle(_ style: Tokens.BottomBarStyle) -> some View {
    environment(\.bloomBottomBarStyle, style).environment(\.bloomTabBarStyle, .bloom)
  }
}
#endif
