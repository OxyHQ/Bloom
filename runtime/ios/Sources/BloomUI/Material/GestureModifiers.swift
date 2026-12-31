// The universal modifiers Mention's screens write for touch, motion and presentation (Kotlin's LayerGestures.kt and Modifiers.kt, the
// DOM's): a drag and a pinch with their ends, a double tap, a shake, a view coming on screen, a press that fades, a hit area, a view that
// follows the scroll (`.scrollLinked`, `.sticky`), the screen's background, and the popover and the full-screen cover.
#if canImport(SwiftUI)
import SwiftUI
import Bloom
#if canImport(CoreMotion) && os(iOS)
import CoreMotion
#endif

// ---- drag and pinch -----------------------------------------------------------------------

/// What a drag tells (`.drag { d in … }`): how far the finger has gone since it went down, how fast, and where it went down from the
/// view's top leading corner, in points and points a second; along one axis, the other reads 0.
public struct BloomDragValue: Sendable {
  public let x: Double
  public let y: Double
  public let velocityX: Double
  public let velocityY: Double
  public let startX: Double
  public let startY: Double
}

/// What a pinch tells (`.pinch { p in … }`): the fingers' spread as a factor of where it began, how fast it changes (a second), and
/// their turn since it began (degrees, clockwise).
public struct BloomPinchValue: Sendable {
  public let scale: Double
  public let velocity: Double
  public let rotation: Double
}

private func dragValue(_ v: DragGesture.Value, _ axis: Tokens.Axis?, ended: Bool = true) -> BloomDragValue {
  let dx = v.translation.width, dy = v.translation.height
  let vx = ended ? v.velocity.width : 0, vy = ended ? v.velocity.height : 0
  switch axis {
  case .horizontal?: return BloomDragValue(x: dx, y: 0, velocityX: vx, velocityY: 0, startX: v.startLocation.x, startY: v.startLocation.y)
  case .vertical?: return BloomDragValue(x: 0, y: dy, velocityX: 0, velocityY: vy, startX: v.startLocation.x, startY: v.startLocation.y)
  case nil: return BloomDragValue(x: dx, y: dy, velocityX: vx, velocityY: vy, startX: v.startLocation.x, startY: v.startLocation.y)
  }
}

/// A drag along `axis` starts only once the finger has gone further along it than across it, so a scroll the other way stays the
/// scroll's.
private func along(_ v: DragGesture.Value, _ axis: Tokens.Axis?) -> Bool {
  switch axis {
  case .horizontal?: abs(v.translation.width) >= abs(v.translation.height)
  case .vertical?: abs(v.translation.height) >= abs(v.translation.width)
  case nil: true
  }
}

// Only an opted-in vertical drag coordinates with the enclosing scroll.
// ScrollView provides the nearest edge, the content asks it to hold still
// only while the drawer is compact. Both gesture readers get the same flag.
private enum DragFromTopKey: EnvironmentKey { static let defaultValue: Bool? = nil }
enum HoldScrollForDrag: PreferenceKey {
  static var defaultValue: Bool { false }
  static func reduce(value: inout Bool, nextValue: () -> Bool) {
    let child = nextValue()
    value = value || child
  }
}
private enum AtScrollTopKey: EnvironmentKey { static let defaultValue = true }
extension EnvironmentValues {
  var bloomAtScrollTop: Bool {
    get { self[AtScrollTopKey.self] }
    set { self[AtScrollTopKey.self] = newValue }
  }
  fileprivate var dragFromTop: Bool? {
    get { self[DragFromTopKey.self] }
    set { self[DragFromTopKey.self] = newValue }
  }
}
private struct DragReader: ViewModifier {
  @Environment(\.dragFromTop) private var fromTop
  @Environment(\.bloomAtScrollTop) private var atTop
  @State private var yielded = false
  let axis: Tokens.Axis?
  let changed: (@MainActor (BloomDragValue) -> Void)?
  let ended: (@MainActor (BloomDragValue) -> Void)?
  @State private var engaged = false
  func body(content: Content) -> some View {
    content.simultaneousGesture(
      DragGesture(minimumDistance: 10)
        .onChanged { v in
          if !engaged && !yielded {
            yielded = fromTop == true && (!atTop || v.translation.height <= 0)
            engaged = !yielded && along(v, axis)
          }
          if engaged { changed?(dragValue(v, axis, ended: true)) }
        }
        .onEnded { v in
          if engaged || (fromTop == nil && ended != nil && along(v, axis)) { ended?(dragValue(v, axis)) }
          engaged = false
          yielded = false
        }
    )
  }
}

// Magnification and rotation can first arrive in different samples. Both
// belong to one gesture, with one origin and the same final value.
@MainActor struct PinchProgress {
  private var last: Date?
  private(set) var value = BloomPinchValue(scale: 1, velocity: 0, rotation: 0)

  mutating func update(
    start: CGPoint, magnification: Double?, rotation: Double?, at now: Date,
    began: (@MainActor ((x: Double, y: Double)) -> Void)?
  ) {
    if last == nil { began?((x: start.x, y: start.y)) }
    let scale = magnification ?? value.scale
    let elapsed = last.map { now.timeIntervalSince($0) } ?? 0
    let speed = elapsed > 0 ? (scale - value.scale) / elapsed : value.velocity
    value = BloomPinchValue(scale: scale, velocity: speed, rotation: rotation ?? value.rotation)
    last = now
  }
}

private struct PinchReader: ViewModifier {
  let began: (@MainActor ((x: Double, y: Double)) -> Void)?
  let changed: (@MainActor (BloomPinchValue) -> Void)?
  let ended: (@MainActor (BloomPinchValue) -> Void)?
  @State private var progress = PinchProgress()
  @GestureState private var tracking = false
  func body(content: Content) -> some View {
    content.simultaneousGesture(
      MagnifyGesture().simultaneously(with: RotateGesture())
        .updating($tracking) { _, active, _ in active = true }
        .onChanged { v in
          guard let start = v.first?.startLocation ?? v.second?.startLocation else { return }
          progress.update(start: start, magnification: v.first.map { Double($0.magnification) },
                          rotation: v.second?.rotation.degrees, at: Date(), began: began)
          changed?(progress.value)
        }
        .onEnded { _ in
          ended?(progress.value)
          progress = PinchProgress()
        }
    )
    // SwiftUI can cancel a gesture without calling onEnded.
    .onChange(of: tracking) { _, active in if !active { progress = PinchProgress() } }
  }
}

// Both a standalone double tap and a press target use the same local coordinates.
@MainActor func bloomDoubleTapGesture(
  _ action: @escaping @MainActor ((x: Double, y: Double)) -> Void
) -> some Gesture {
  SpatialTapGesture(count: 2, coordinateSpace: .local).onEnded { tap in
    action((x: Double(tap.location.x), y: Double(tap.location.y)))
  }
}

extension View {
  /// `.drag(.horizontal) { d in … }`: told as a finger moves the view.
  public func bloomDrag(_ axis: Tokens.Axis? = nil, _ action: @escaping @MainActor (BloomDragValue) -> Void) -> some View {
    modifier(DragReader(axis: axis, changed: action, ended: nil))
  }

  public func bloomDragFromScrollTop(_ enabled: Bool = true) -> some View {
    environment(\.dragFromTop, enabled)
      .preference(key: HoldScrollForDrag.self, value: !enabled)
  }

  /// `.onDragEnded { d in … }`: told where the finger lets go.
  public func bloomOnDragEnded(_ action: @escaping @MainActor (BloomDragValue) -> Void) -> some View {
    modifier(DragReader(axis: nil, changed: nil, ended: action))
  }

  /// `.onPinchBegan { p in … }` reports the local starting midpoint before the first change.
  public func bloomOnPinchBegan(
    _ action: @escaping @MainActor ((x: Double, y: Double)) -> Void,
    onChange: (@MainActor (BloomPinchValue) -> Void)? = nil,
    onEnded: (@MainActor (BloomPinchValue) -> Void)? = nil
  ) -> some View {
    modifier(PinchReader(began: action, changed: onChange, ended: onEnded))
  }

  /// `.pinch { p in … }`: told as two fingers pinch or turn the view.
  public func bloomPinch(_ action: @escaping @MainActor (BloomPinchValue) -> Void) -> some View {
    modifier(PinchReader(began: nil, changed: action, ended: nil))
  }

  /// `.onPinchEnded { p in … }`: told once fewer than two fingers remain.
  public func bloomOnPinchEnded(_ action: @escaping @MainActor (BloomPinchValue) -> Void) -> some View {
    modifier(PinchReader(began: nil, changed: nil, ended: action))
  }

  /// `.onTap { point in … }`: a single tap on the view, given where it went down (points, from the view's top left corner): a live
  /// screenshot whose taps are clicks at the same point, a map. The view is no button (an action is `.onPress`).
  public func bloomOnTap(_ action: @escaping @MainActor ((x: Double, y: Double)) -> Void) -> some View {
    contentShape(Rectangle()).onTapGesture(coordinateSpace: .local) { at in action((x: Double(at.x), y: Double(at.y))) }
  }

  /// `.onDoubleTap { point in … }` receives the second tap in the view's coordinate space.
  public func bloomOnDoubleTap(_ action: @escaping @MainActor ((x: Double, y: Double)) -> Void) -> some View {
    simultaneousGesture(bloomDoubleTapGesture(action))
  }

  /// `.onDoubleTap { … }`.
  public func bloomOnDoubleTap(_ action: @escaping @MainActor () -> Void) -> some View {
    simultaneousGesture(TapGesture(count: 2).onEnded { action() })
  }

  /// `.onHover(enter, leave)`: a pointer (an iPad's trackpad) coming over the view and leaving it.
  public func bloomOnHover(_ enter: (@MainActor () -> Void)?, _ leave: (@MainActor () -> Void)? = nil) -> some View {
    onHover { inside in if inside { enter?() } else { leave?() } }
  }
}

// ---- the device and the screen -------------------------------------------------------------

/// The acceleration past which a move of the device is a shake, gravity included (the DOM's and Android's 2.5 g), told once a second.
let bloomShakeThreshold = 2.5

private struct ShakeReader: ViewModifier {
  let action: @MainActor () -> Void
  #if canImport(CoreMotion) && os(iOS)
  @State private var motion = CMMotionManager()
  @State private var last = Date.distantPast
  #endif
  func body(content: Content) -> some View {
    #if canImport(CoreMotion) && os(iOS)
    content
      .onAppear {
        guard motion.isAccelerometerAvailable else { return }
        motion.accelerometerUpdateInterval = 1.0 / 30
        motion.startAccelerometerUpdates(to: .main) { data, _ in
          guard let a = data?.acceleration else { return }
          let g = (a.x * a.x + a.y * a.y + a.z * a.z).squareRoot()
          let now = Date()
          if g > bloomShakeThreshold, now.timeIntervalSince(last) > 1 {
            last = now
            MainActor.assumeIsolated { action() }
          }
        }
      }
      .onDisappear { motion.stopAccelerometerUpdates() }
    #else
    content
    #endif
  }
}

func bloomIsVisible(_ frame: CGRect, in window: CGRect, viewport: CGRect?, threshold: Double) -> Bool {
  let area = frame.width * frame.height
  guard area > 0 else { return false }
  let shown = frame.intersection(window).intersection(viewport ?? window)
  return !shown.isEmpty && shown.width * shown.height / area >= min(1, max(0, threshold)) - 1e-3
}

private struct VisibilityReader: ViewModifier {
  let threshold: Double
  let action: @MainActor (Bool) -> Void
  @State private var visible = false
  func body(content: Content) -> some View {
    content
      .background {
        GeometryReader { box in
          let frame = box.frame(in: .global)
          // The nearest scroll may end well inside the window (a floating
          // inspector or sheet). Its bounds are in the reader's local space.
          let clip = box.bounds(of: .scrollView)?.offsetBy(dx: frame.minX, dy: frame.minY)
          let now = bloomIsVisible(frame, in: bloomScreenBounds(), viewport: clip, threshold: threshold)
          Color.clear.onChange(of: now, initial: true) { _, value in tell(value) }
        }
      }
      .onDisappear { tell(false) }
  }

  private func tell(_ now: Bool) {
    if now != visible {
      visible = now
      action(now)
    }
  }
}

@MainActor func bloomScreenBounds() -> CGRect {
  #if canImport(UIKit)
  let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
  if let window = scenes.flatMap(\.windows).first(where: \.isKeyWindow) ?? scenes.first?.windows.first { return window.bounds }
  #endif
  return CGRect(x: 0, y: 0, width: 390, height: 844)
}

extension View {
  /// `.onShake { … }`: the device shaken while the view is drawn.
  public func bloomOnShake(_ action: @escaping @MainActor () -> Void) -> some View { modifier(ShakeReader(action: action)) }

  /// `.onVisible { visible in … }`: told `true` once at least `threshold` of the view (half by default) is on screen, `false` once less
  /// of it is or it leaves.
  public func bloomOnVisible(_ threshold: Double = 0.5, _ action: @escaping @MainActor (Bool) -> Void) -> some View {
    modifier(VisibilityReader(threshold: threshold, action: action))
  }

  /// `.screenBackground(.black)`: the screen's own colour, to its edges.
  public func bloomScreenBackground(_ color: BloomColor) -> some View { modifier(ScreenFill(color: color)) }

  /// The HStack owns the gutter on SwiftUI. Descendants use the panel
  /// boundary to keep in-page toolbars out of the window's shared bar.
  public func bloomPanelGap(_ gap: Tokens.Space) -> some View { modifier(BloomPanelBoundary()) }
  public func bloomPanelGap(_ gap: Double) -> some View { modifier(BloomPanelBoundary()) }

  /// On a single-panel host the screen already has all the available space.
  public func bloomExpandedPanel(_ panel: Tokens.PanelId) -> some View { self }
}

private struct ScreenFill: ViewModifier {
  let color: BloomColor
  @Environment(\.bloomPalette) private var palette
  func body(content: Content) -> some View { content.background { palette.color(color).ignoresSafeArea() } }
}

// ---- press, hit and pointer -----------------------------------------------------------------

private struct PressFade: ViewModifier {
  let opacity: Double
  @State private var pressed = false
  func body(content: Content) -> some View {
    content
      .opacity(pressed ? opacity : 1)
      .simultaneousGesture(DragGesture(minimumDistance: 0).onChanged { _ in pressed = true }.onEnded { _ in pressed = false })
      .animation(.easeOut(duration: 0.12), value: pressed)
  }
}

extension View {
  /// `.pressFade("70")`: the view at that opacity while a finger is down on it.
  public func bloomPressFade(_ opacity: Tokens.Opacity = .half) -> some View { modifier(PressFade(opacity: opacity.value)) }
  public func bloomPressFade(_ opacity: Double) -> some View { modifier(PressFade(opacity: opacity)) }

  /// `.hitSlop(.lg)`: the press reaches that far past the view's edges.
  public func bloomHitSlop(_ edge: Tokens.PhysicalEdge = .all, _ slop: Tokens.HitSlop) -> some View {
    contentShape(Rectangle().inset(by: -CGFloat(slop.value)))
  }
  public func bloomHitSlop(_ slop: Tokens.HitSlop) -> some View { contentShape(Rectangle().inset(by: -CGFloat(slop.value))) }

  /// `.allowsHitTesting(false)`: presses pass through the view.
  public func bloomAllowsHitTesting(_ allows: Bool) -> some View { allowsHitTesting(allows) }

  /// `.allowsHitTesting(.children)`: presses pass through the view's own area to what is under it, its children still take
  /// theirs (a SwiftUI stack without a fill already does); `.self`: the view takes them, never its children.
  @ViewBuilder public func bloomAllowsHitTesting(_ mode: Tokens.HitTesting) -> some View {
    switch mode {
    case .children: self
    case .self: allowsHitTesting(false).overlay(Color.clear.contentShape(Rectangle()))
    }
  }

  /// `.cursor(.pointer)`: the web's pointer shape; a touch screen draws none.
  public func bloomCursor(_ cursor: Tokens.Cursor) -> some View { self }

  /// `.scale(.swell)`, `.scale(1.2)`: drawn that many times its size about its centre, its layout unscaled.
  public func bloomScale(_ token: Tokens.Scale, anchor: Tokens.Anchor = .center) -> some View { scaleEffect(token.value, anchor: anchor.unitPoint) }
  public func bloomScale(_ factor: Double, anchor: Tokens.Anchor = .center) -> some View { scaleEffect(factor, anchor: anchor.unitPoint) }

  /// `.matchedGeometry(id, namespace)`: SwiftUI's matched geometry.
  public func bloomMatchedGeometry<ID: Hashable>(_ id: ID, _ namespace: Namespace.ID) -> some View {
    matchedGeometryEffect(id: id, in: namespace)
  }
}

// ---- following the scroll -------------------------------------------------------------------

/// Where the view sat when it first appeared in its scroll view: what the scroll since is measured from.
private struct ScrollFollow: ViewModifier {
  let over: ClosedRange<Double>
  let scale: Double?
  let x: Double?
  let y: Double?
  let opacity: Double?
  let anchor: UnitPoint
  @State private var origin: CGFloat? = nil

  func body(content: Content) -> some View {
    content
      .visualEffect { [origin, over, scale, x, y, opacity, anchor] effect, proxy in
        let minY = proxy.frame(in: .scrollView).minY
        let scrolled = Double((origin ?? minY) - minY)
        let lo = over.lowerBound, hi = over.upperBound
        let t = hi <= lo ? (scrolled >= lo ? 1.0 : 0.0) : min(1, max(0, (scrolled - lo) / (hi - lo)))
        let s = 1 + ((scale ?? 1) - 1) * t
        return effect
          .scaleEffect(s, anchor: anchor)
          .offset(x: (x ?? 0) * t, y: (y ?? 0) * t)
          .opacity(1 + ((opacity ?? 1) - 1) * t)
      }
      .background {
        GeometryReader { box in
          Color.clear.onAppear { if origin == nil { origin = box.frame(in: .scrollView).minY } }
        }
      }
  }
}

/// `.sticky(.top)`: the view keeps to the top of its scroll view once the scroll reaches it, over what scrolls under it.
private struct Sticky: ViewModifier {
  let edge: Tokens.StickyEdge
  func body(content: Content) -> some View {
    content
      .visualEffect { effect, proxy in
        let frame = proxy.frame(in: .scrollView)
        return effect.offset(y: edge == .bottom ? 0 : max(0, -frame.minY))
      }
      .zIndex(1)
  }
}

extension Tokens.Anchor {
  var unitPoint: UnitPoint {
    switch self {
    case .center: .center
    case .top: .top
    case .bottom: .bottom
    case .leading: .leading
    case .trailing: .trailing
    case .topLeading: .topLeading
    case .topTrailing: .topTrailing
    case .bottomLeading: .bottomLeading
    case .bottomTrailing: .bottomTrailing
    }
  }
}

extension View {
  /// `.scrollLinked(over: 0...120, scale: 0.6, y: -20)`: through `over` of the scroll, the view moves from itself to those values,
  /// linear and clamped.
  public func bloomScrollLinked(
    over: ClosedRange<Double>, scale: Double? = nil, x: Double? = nil, y: Double? = nil, opacity: Double? = nil,
    anchor: Tokens.Anchor = .center
  ) -> some View {
    modifier(ScrollFollow(over: over, scale: scale, x: x, y: y, opacity: opacity, anchor: anchor.unitPoint))
  }

  public func bloomSticky(_ edge: Tokens.StickyEdge = .top) -> some View { modifier(Sticky(edge: edge)) }
}

// ---- presentation ---------------------------------------------------------------------------

extension View {
  /// `.popover($open, view)`: a floating panel; on a phone the system presents it as a sheet.
  public func bloomPopover<Panel: View>(_ isPresented: Binding<Bool>, _ panel: Panel) -> some View {
    popover(isPresented: isPresented) { panel }
  }

  /// `.popover($open, Popover { … }.side(.top))`: Bloom's popover, a floating panel on every size class (a phone's too).
  public func bloomPopover<Content: View>(_ isPresented: Binding<Bool>, _ panel: Popover<Content>) -> some View {
    popover(isPresented: isPresented, arrowEdge: panel.arrowEdge) { panel.presentationCompactAdaptation(.popover) }
  }

  /// `.fullScreenCover($open, view)`: a screen over the whole app (the media viewer, `Gallery`); the app's bottom toolbar goes while it is
  /// up and comes back as it closes, on the toolbar's motion.
  public func bloomFullScreenCover<Cover: View>(_ isPresented: Binding<Bool>, _ cover: Cover) -> some View {
    #if os(iOS)
    fullScreenCover(isPresented: isPresented) { cover }.bloomCoversBottomToolbar(isPresented.wrappedValue)
    #else
    sheet(isPresented: isPresented) { cover }.bloomCoversBottomToolbar(isPresented.wrappedValue)
    #endif
  }
}
#endif
