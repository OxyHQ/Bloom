// The material's effects that iOS has no one system view for, drawn by the one material
// (Material.swift's rule: nothing else in BloomUI blurs). Their numbers are today's Bloom on
// iOS, by source:
//
// - `BloomMotion`: src/motion/recipes.ts (`select`, `expand`), the sheet's springs
//   (src/bottom-sheet/BottomSheetBase.tsx `springSpecOf`), `SELECTION_FADE`.
// - `BloomBackdrop`: what dims and blurs behind a sheet or a menu (src/overlay/Overlay.tsx:
//   expo-blur intensity 80, tint dark, the dim black at 0.7 for SheetShell and Dialog).
// - `BloomProgressiveBlur`: the band under the tab bar (src/progressive-blur/ProgressiveBlur.tsx:
//   ten stacked blurs anchored to the edge, at 100…16% of the band, and the tail gradient in the
//   surface fill).
// - `BloomTopToolbarScrim`: the top toolbar's flat smoothstep scrim (src/top-toolbar/EdgeScrim.tsx).
#if canImport(SwiftUI)
import SwiftUI

/// Bloom's motion recipes, as SwiftUI animations.
public enum BloomMotion {
  /// `select`: 420 ms, damping ratio 0.82 (a tab's highlight settling).
  public static let select = Animation.spring(response: 0.42, dampingFraction: 0.82)
  /// `expand`: 380 ms, critically damped (the tab bar minimizing and expanding).
  public static let expand = Animation.spring(response: 0.38, dampingFraction: 1)
  /// `SELECTION_FADE`: 160 ms, Reanimated's default in-out quad.
  public static let selectionFade = Animation.timingCurve(0.455, 0.03, 0.515, 0.955, duration: 0.16)
  /// The sheet's spring when a drag returns to its resting position.
  public static func sheet(velocity: Double = 0) -> Animation {
    .interpolatingSpring(mass: 0.8, stiffness: 300, damping: 25, initialVelocity: velocity)
  }
  /// A presented sheet travels once between its endpoints, including over long matched distances.
  public static let sheetEnter = Animation.timingCurve(0.20, 0.80, 0.20, 1, duration: 0.28)
  public static let sheetLeave = Animation.timingCurve(0.35, 0, 0.65, 1, duration: 0.20)
  /// A sheet's and its backdrop's fade: 250 ms in-out quad.
  public static let sheetFade = Animation.timingCurve(0.455, 0.03, 0.515, 0.955, duration: 0.25)
}

/// What is behind a sheet or a menu: Bloom's one scrim (`GlassTokens`, spec.glass.scrim, the web's `.bl-backdrop` and Android's
/// `bloomBackdrop`): the page blurred under the scrim's colour, at `progress` (the sheet's presence: 1 open, 0 gone, between while
/// dragged). With less transparency, the colour alone.
public struct BloomBackdrop: View {
  let progress: Double
  @Environment(\.accessibilityReduceTransparency) private var reduceTransparency
  @Environment(\.colorSchemeContrast) private var contrast
  private let protectContent: Bool

  /// Protect dense content like a photo viewer's source when the material
  /// cannot reliably separate it from the controls.
  public init(progress: Double, protectContent: Bool = false) {
    self.progress = progress
    self.protectContent = protectContent
  }

  static func scrimOpacity(protectContent: Bool, reduceTransparency: Bool, contrast: ColorSchemeContrast) -> Double {
    protectContent && (reduceTransparency || contrast == .increased) ? 1 : GlassTokens.scrimAlpha
  }

  public var body: some View {
    let opacity = Self.scrimOpacity(protectContent: protectContent, reduceTransparency: reduceTransparency, contrast: contrast)
    SwiftUI.ZStack {
      if !reduceTransparency && opacity < 1 {
        Rectangle().fill(.ultraThinMaterial).environment(\.colorScheme, .dark).opacity(progress)
      }
      GlassTokens.scrimColor.opacity(opacity * progress)
    }
    .ignoresSafeArea()
  }
}

/// A band of blur that fades out from an edge: ten stacked blurs, each anchored to the edge and
/// a shorter share of the band (100, 88 … 16%), so the blur is ten deep at the edge and one at
/// the far side, and the surface fill's tail over them.
public struct BloomProgressiveBlur: View {
  /// The ten layers' heights, as shares of the band.
  static let layers: [Double] = [1.0, 0.88, 0.76, 0.64, 0.54, 0.44, 0.36, 0.28, 0.22, 0.16]
  /// One layer: expo-blur's intensity 5 of 100, a light share of the system's thinnest material.
  static let layerOpacity = 0.1
  /// The tail: the surface fill at these opacities, from the edge out.
  static let tail: [(Double, Double)] = [(0.7, 0), (0.32, 0.42), (0.08, 0.68), (0, 0.88)]

  let edge: VerticalEdge
  let height: Double
  @Environment(\.bloomPalette) private var palette
  @Environment(\.accessibilityReduceTransparency) private var reduceTransparency

  public init(edge: VerticalEdge = .bottom, height: Double) {
    self.edge = edge
    self.height = height
  }

  public var body: some View {
    let alignment: Alignment = edge == .bottom ? .bottom : .top
    let surface = palette.rgba(.background)
    SwiftUI.ZStack(alignment: alignment) {
      ForEach(Array(Self.layers.enumerated()), id: \.offset) { _, share in
        layer.frame(height: CGFloat(height * share))
      }
      LinearGradient(
        stops: Self.tail.map { Gradient.Stop(color: surface.color.opacity($0.0), location: CGFloat($0.1)) },
        startPoint: edge == .bottom ? .bottom : .top,
        endPoint: edge == .bottom ? .top : .bottom
      )
    }
    .frame(height: CGFloat(height), alignment: alignment)
    .allowsHitTesting(false)
  }

  @ViewBuilder private var layer: some View {
    if reduceTransparency {
      // expo-blur's flat tint for intensity 5.
      palette.scheme == .dark
        ? SwiftUI.Color(red: 25 / 255, green: 25 / 255, blue: 25 / 255).opacity(0.039)
        : SwiftUI.Color(red: 249 / 255, green: 249 / 255, blue: 249 / 255).opacity(0.039)
    } else {
      Rectangle().fill(.ultraThinMaterial).opacity(Self.layerOpacity).environment(\.colorScheme, palette.scheme)
    }
  }
}

/// The top toolbar's scrim holds the page's fill under the title, fading through the last 48 points.
public struct BloomTopToolbarScrim: View {
  /// The top toolbar row under the status bar (Bloom's 56).
  public static let rowHeight = 56.0
  /// How far past the top toolbar the scrim runs (`OUTER_INSET`).
  public static let outerInset = 12.0
  /// How far the content scrolls before the scrim is whole (`scrollThreshold`).
  public static let threshold = bloomStackEdgeScroll

  let progress: Double
  let fill: BloomColor
  @Environment(\.bloomPalette) private var palette

  public init(progress: Double, fill: BloomColor = BloomColor(.background)) {
    self.progress = progress
    self.fill = fill
  }

  /// The scroll offset's share of the threshold, clamped (what drives `progress`).
  public static func progress(scrollY: Double, threshold: Double = threshold) -> Double {
    min(max(scrollY / max(threshold, 1), 0), 1)
  }

  /// EdgeScrim's stops: 17 smoothstep stops (`1 - t²(3 - 2t)`, rounded to 1e-4) after an opaque
  /// hold of `hold` (the status bar's share of the scrim).
  public static func stops(hold: Double) -> [(opacity: Double, location: Double)] {
    stops(hold: hold, toolbar: false)
  }

  private static func stops(hold: Double, toolbar: Bool) -> [(opacity: Double, location: Double)] {
    var out: [(Double, Double)] = hold > 0 ? [(1, 0)] : []
    for i in 0...16 {
      let t = Double(i) / 16
      let u = toolbar ? t * t * t : t
      let opacity = ((1 - u * u * (3 - 2 * u)) * 1e4).rounded() / 1e4
      out.append((opacity, hold + (1 - hold) * t))
    }
    return out
  }

  /// Composite the strip's fill over the gradient once, so its arrival cannot uncover the title.
  static func toolbarStops(height: Double, edge: Double, fill: Double) -> [(opacity: Double, location: Double)] {
    stops(hold: max(0, 1 - 48 / max(1, height)), toolbar: true).map {
      (fill + (1 - fill) * edge * $0.opacity, $0.location)
    }
  }

  static func gradient(_ color: SwiftUI.Color, height: Double, edge: Double, fill: Double) -> LinearGradient {
    let profile = toolbarStops(height: height, edge: edge, fill: fill)
    return LinearGradient(
      stops: profile.map { Gradient.Stop(color: color.opacity($0.opacity), location: CGFloat($0.location)) },
      startPoint: .top, endPoint: .bottom)
  }

  public var body: some View {
    GeometryReader { proxy in
      let top = Double(proxy.safeAreaInsets.top)
      let height = top + Self.rowHeight + Self.outerInset
      Self.gradient(palette.color(fill), height: height, edge: bloomToolbarEdgeAlpha * progress, fill: 0)
      .frame(height: CGFloat(height))
      .ignoresSafeArea(edges: .top)
    }
    .allowsHitTesting(false)
  }
}

/// The scroll offset of the screen's scroll view, for the chrome over it (the top toolbar's scrim, the
/// tab bar's minimize): BloomUI's `ScrollView` and `VirtualList` set it.
public struct BloomScrollOffsetKey: PreferenceKey {
  public static let defaultValue = 0.0
  public static func reduce(value: inout Double, nextValue: () -> Double) {
    value = max(value, nextValue())
  }
}

extension View {
  /// Only the reading viewport fades at a measured toolbar. The controls
  /// stay outside the mask even when the keyboard changes the available height.
  func bloomInsetEdge(_ edge: VerticalEdge, enabled: Bool) -> some View {
    bloomWhen(enabled) { view in
      view.mask {
        GeometryReader { proxy in
          let ramp = min(0.06, 8 / max(1, proxy.size.height))
          SwiftUI.LinearGradient(stops: [
            .init(color: .clear, location: 0),
            .init(color: .black, location: ramp),
            .init(color: .black, location: 1)
          ], startPoint: edge == .top ? .top : .bottom, endPoint: edge == .top ? .bottom : .top)
        }
      }
    }
  }

  /// Reports the scroll view's offset as `BloomScrollOffsetKey` (iOS 18's scroll geometry; on
  /// iOS 17 the content's frame in the scroll view's space).
  func bloomReportsScrollOffset(_ offset: Binding<Double>) -> some View {
    Group {
      if #available(iOS 18.0, macOS 15.0, *) {
        self.onScrollGeometryChange(for: Double.self, of: { Double($0.contentOffset.y + $0.contentInsets.top) }) { _, y in
          offset.wrappedValue = y
        }
      } else {
        self
      }
    }
    .preference(key: BloomScrollOffsetKey.self, value: offset.wrappedValue)
  }

  /// The top toolbar's scrim over the view, driven by its scroll view's offset.
  public func bloomTopToolbarScrim(fill: BloomColor = BloomColor(.background)) -> some View {
    overlayPreferenceValue(BloomScrollOffsetKey.self, alignment: .top) { y in
      BloomTopToolbarScrim(progress: BloomTopToolbarScrim.progress(scrollY: y), fill: fill)
    }
  }
}
#endif
