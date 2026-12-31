// Bloom's gradients on SwiftUI, as Android draws them (runtime/android/so/oxy/bloom/ui/Views.kt, `LinearGradient`, `RadialGradient` and
// `EdgeScrim`):
//
// - `LinearGradient(colors: […], startPoint: .top, endPoint: .bottom)` and `LinearGradient(stops: [Gradient.Stop(color:location:), …], …)`
//   (SwiftUI's labels): its colours from one unit point of its box to the other, filling the space it is given. Colours are Bloom's
//   (theme roles, resolved where it paints, so it follows the scheme); colours given evenly spaced from 0 to 1, stops clamped to
//   [0, 1] and kept in order (a stop before the one ahead of it is at that one's location). One colour, or no direction, paints the
//   first colour over the box.
// - `EdgeScrim(.top)`: a colour (`.color`, the surface's fill by default) solid at one edge and fading to nothing at the other, down
//   Bloom's 17 smoothstep stops (`EdgeScrim.tsx`), its own alpha kept under each stop's. As wide as it is given; its frame sets its
//   height.
//
// An app's generated file imports only the SwiftUI declarations it names, so its `LinearGradient` and `Gradient` are these. Inside
// BloomUI the names shadow SwiftUI's: `Gradient` is SwiftUI's own type, and `LinearGradient` keeps SwiftUI's initialisers (SwiftUI
// colours, stops, a gradient) and is a `ShapeStyle` too, so `shape.fill(LinearGradient(…))` and `.mask { LinearGradient(…) }` draw as
// before. Those initialisers are disfavoured, so a file that imports SwiftUI whole picks SwiftUI's own where both fit.
#if canImport(SwiftUI)
import SwiftUI

/// `Gradient.Stop(color:location:)` in an app's file: SwiftUI's gradient and its stops (the same type BloomUI's own files use).
public typealias Gradient = SwiftUI.Gradient
/// SwiftUI's unit point, for a `RadialGradient`'s `center: UnitPoint(x: 0.37, y: 0.32)` off the named points.
public typealias UnitPoint = SwiftUI.UnitPoint

/// A stop made in Bloom retains its colour role until the paint resolves
/// in the current view. Native SwiftUI stops remain usable by system views.
public struct BloomGradientStop: Hashable, Sendable {
  let color: BloomColor
  let location: Double
  public init(color: BloomColor, location: Double) {
    self.color = color
    self.location = location
  }
}

/// `LinearGradient(colors: [.vivid, end], startPoint: .top, endPoint: .bottom)`: Bloom's gradient node, a view and a shape style.
public struct LinearGradient: View, ShapeStyle {
  enum Paint: Hashable, Sendable {
    /// Bloom colours, evenly spaced, resolved in the theme where it paints.
    case colors([BloomColor])
    /// SwiftUI's stops, as given.
    case stops([SwiftUI.Gradient.Stop])
    case themed([BloomGradientStop])
  }

  private let paint: Paint
  private let startPoint: UnitPoint
  private let endPoint: UnitPoint

  public init(colors: [BloomColor], startPoint: UnitPoint, endPoint: UnitPoint) {
    self.paint = .colors(colors)
    self.startPoint = startPoint
    self.endPoint = endPoint
  }

  public init(stops: [BloomGradientStop], startPoint: UnitPoint, endPoint: UnitPoint) {
    self.paint = .themed(stops)
    self.startPoint = startPoint
    self.endPoint = endPoint
  }

  /// SwiftUI's colours (BloomUI's own drawing).
  @_disfavoredOverload
  public init(colors: [SwiftUI.Color], startPoint: UnitPoint, endPoint: UnitPoint) {
    let locations = BloomGradientStops.even(colors.count)
    self.paint = .stops(zip(colors, locations).map { SwiftUI.Gradient.Stop(color: $0, location: CGFloat($1)) })
    self.startPoint = startPoint
    self.endPoint = endPoint
  }

  /// `LinearGradient(stops: [Gradient.Stop(color: .clear, location: 0), …], …)`.
  @_disfavoredOverload
  public init(stops: [SwiftUI.Gradient.Stop], startPoint: UnitPoint, endPoint: UnitPoint) {
    self.paint = .stops(stops)
    self.startPoint = startPoint
    self.endPoint = endPoint
  }

  /// SwiftUI's gradient (BloomUI's own drawing).
  @_disfavoredOverload
  public init(gradient: SwiftUI.Gradient, startPoint: UnitPoint, endPoint: UnitPoint) {
    self.paint = .stops(gradient.stops)
    self.startPoint = startPoint
    self.endPoint = endPoint
  }

  /// The stops it paints in `palette`: clamped and in order.
  nonisolated func resolvedStops(in palette: BloomPalette) -> [SwiftUI.Gradient.Stop] {
    Self.resolvedStops(paint, in: palette)
  }

  /// A gradient's stops in `palette` (`LinearGradient`'s and `RadialGradient`'s): clamped and in order.
  nonisolated static func resolvedStops(_ paint: Paint, in palette: BloomPalette) -> [SwiftUI.Gradient.Stop] {
    let given: [(SwiftUI.Color, Double)]
    switch paint {
    case .colors(let colors):
      given = zip(colors.map { palette.color($0) }, BloomGradientStops.even(colors.count)).map { ($0, $1) }
    case .themed(let stops):
      given = stops.map { (palette.color($0.color), $0.location) }
    case .stops(let stops):
      given = stops.map { ($0.color, Double($0.location)) }
    }
    let locations = BloomGradientStops.ordered(given.map(\.1))
    return zip(given, locations).map { SwiftUI.Gradient.Stop(color: $0.0, location: CGFloat($1)) }
  }

  nonisolated public func resolve(in environment: EnvironmentValues) -> SwiftUI.LinearGradient {
    let stops = resolvedStops(in: environment.bloomPalette)
    // One colour, or no direction: the first colour over the whole box.
    if let first = stops.first, stops.count == 1 || startPoint == endPoint {
      return SwiftUI.LinearGradient(colors: [first.color, first.color], startPoint: .top, endPoint: .bottom)
    }
    return SwiftUI.LinearGradient(stops: stops, startPoint: startPoint, endPoint: endPoint)
  }

  public var body: some View {
    Rectangle().fill(self)
  }
}

/// `RadialGradient(colors: [.primary, .clear], center: .center, startRadius: 0, endRadius: 120)`: Bloom's radial gradient node, a view
/// and a shape style. Its colours in circles round a unit point of its box, the first at `startRadius` points and the last at
/// `endRadius` (SwiftUI's own, its colours Bloom's, resolved where it paints). One colour, or no ring, paints the first colour.
public struct RadialGradient: View, ShapeStyle {
  private let paint: LinearGradient.Paint
  private let center: UnitPoint
  private let startRadius: Double
  private let endRadius: Double

  public init(colors: [BloomColor], center: UnitPoint, startRadius: Double, endRadius: Double) {
    self.paint = .colors(colors)
    self.center = center
    self.startRadius = startRadius
    self.endRadius = endRadius
  }

  public init(stops: [BloomGradientStop], center: UnitPoint, startRadius: Double, endRadius: Double) {
    self.paint = .themed(stops)
    self.center = center
    self.startRadius = startRadius
    self.endRadius = endRadius
  }

  /// `RadialGradient(stops: [Gradient.Stop(color: .black, location: 0), …], …)`.
  @_disfavoredOverload
  public init(stops: [SwiftUI.Gradient.Stop], center: UnitPoint, startRadius: Double, endRadius: Double) {
    self.paint = .stops(stops)
    self.center = center
    self.startRadius = startRadius
    self.endRadius = endRadius
  }

  nonisolated public func resolve(in environment: EnvironmentValues) -> SwiftUI.RadialGradient {
    let stops = LinearGradient.resolvedStops(paint, in: environment.bloomPalette)
    let start = max(0, startRadius)
    let end = max(start, endRadius)
    if let first = stops.first, stops.count == 1 || end <= 0 {
      return SwiftUI.RadialGradient(colors: [first.color, first.color], center: center, startRadius: 0, endRadius: 1)
    }
    return SwiftUI.RadialGradient(stops: stops, center: center, startRadius: CGFloat(start), endRadius: CGFloat(end))
  }

  public var body: some View {
    Rectangle().fill(self)
  }
}

/// Where a gradient's stops sit (the TS runtime's `gradientStops`).
enum BloomGradientStops {
  /// `count` colours evenly spaced from 0 to the last at 1 (a single colour at 0).
  static func even(_ count: Int) -> [Double] {
    let last = count - 1
    return (0..<max(count, 0)).map { last <= 0 ? 0 : Double($0) / Double(last) }
  }

  /// Each location clamped to [0, 1] and never before the one ahead of it.
  static func ordered(_ locations: [Double]) -> [Double] {
    var previous = 0.0
    return locations.map { location in
      let clamped = location.isNaN ? 0 : min(max(location, 0), 1)
      previous = max(previous, clamped)
      return previous
    }
  }
}

// ---- EdgeScrim -----------------------------------------------------------------------------------

/// `EdgeScrim(.top)`, `.color(.black.opacity(0.4))`: a colour solid at `edge` and fading to nothing at the other, Bloom's smoothstep.
public struct EdgeScrim: View {
  let edge: Tokens.ScrimEdge
  var tint = BloomColor(.surfaceFill)
  @Environment(\.bloomPalette) private var palette

  public init(_ edge: Tokens.ScrimEdge = .top) {
    self.edge = edge
  }

  /// `.color(…)`: the colour it fades from (the surface's fill by default).
  public func color(_ color: BloomColor) -> Self { var s = self; s.tint = color; return s }

  /// The ramp from the solid edge (17 stops, top to bottom): each stop's share of the colour's alpha and its location.
  static func ramp(bottom: Bool) -> [(alpha: Double, location: Double)] {
    let drawn = BloomTopToolbarScrim.stops(hold: 0).map { (alpha: $0.opacity, location: bottom ? 1 - $0.location : $0.location) }
    return bottom ? drawn.reversed() : drawn
  }

  public var body: some View {
    let base = palette.resolved(tint)
    let stops = Self.ramp(bottom: edge == .bottom).map { stop -> SwiftUI.Gradient.Stop in
      var c = base
      c.alpha *= stop.alpha
      return SwiftUI.Gradient.Stop(color: c.color, location: CGFloat(stop.location))
    }
    Rectangle()
      .fill(SwiftUI.LinearGradient(stops: stops, startPoint: .top, endPoint: .bottom))
      .frame(maxWidth: .infinity)
      .accessibilityHidden(true)
  }
}
#endif
