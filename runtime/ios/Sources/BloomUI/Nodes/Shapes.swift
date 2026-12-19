// Bloom's silhouettes and its spinner on SwiftUI, drawn from the same tables as the DOM runtime
// (`Generated/ShapeTables.generated.swift`, baked from `runtime/web/src/shapes.ts` and `src/shape-morph`).
#if canImport(SwiftUI)
import SwiftUI
#endif
import Foundation

/// Bloom's silhouettes: a name's outline in its own square.
public enum BloomShapes {
  private static let lock = NSLock()
  nonisolated(unsafe) private static var parsed: [String: [PathSegment]] = [:]

  /// The outline of `name` and the side of the square it is drawn in; nil for the circle and a name Bloom has not.
  public static func outline(_ name: String?) -> (segments: [PathSegment], box: Double)? {
    guard let name, name != "circle" else { return nil }
    let d: String
    let box: Double
    if name == "squircle" {
      d = ShapeTables.squircle
      box = 1
    } else if let path = ShapeTables.paths[name] {
      d = path
      box = ShapeTables.viewBox
    } else {
      return nil
    }
    lock.lock()
    defer { lock.unlock() }
    if let hit = parsed[name] { return (hit, box) }
    let segments = SVGPath.parse(d)
    parsed[name] = segments
    return (segments, box)
  }
}

/// The spinner's frames (`ShapeTables.frameSegments`), decoded once: `[x0, y0, …]` per frame, in the frame box.
enum SpinnerFrames {
  static let points: [Double] = {
    let perSegment = ShapeTables.stepsPerSegment * ShapeTables.pointsPerFrame * 2
    var out = [Double](repeating: 0, count: ShapeTables.frameSegments.count * perSegment)
    for (s, text) in ShapeTables.frameSegments.enumerated() {
      let bytes = [UInt8](Data(base64Encoded: text) ?? Data())
      for i in 0..<min(perSegment, bytes.count / 2) {
        let word = Int(bytes[i * 2]) | Int(bytes[i * 2 + 1]) << 8
        out[s * perSegment + i] = Double(word) / ShapeTables.frameScale - ShapeTables.frameOffset
      }
    }
    return out
  }()

  /// The outline at `phase` (a fractional frame) blended from its two frames, as points in the frame box.
  static func outline(at phase: Double) -> [(Double, Double)] {
    let pts = points
    let n = ShapeTables.pointsPerFrame
    let i = Int(phase.rounded(.down)) % ShapeTables.frameCount
    let t = phase - phase.rounded(.down)
    let a = i * n * 2
    let b = ((i + 1) % ShapeTables.frameCount) * n * 2
    return (0..<n).map { k in
      (pts[a + k * 2] + (pts[b + k * 2] - pts[a + k * 2]) * t,
       pts[a + k * 2 + 1] + (pts[b + k * 2 + 1] - pts[a + k * 2 + 1]) * t)
    }
  }

  /// One shape turns into the next in 650 ms; the whole of it turns once every 5 s (the DOM's `spinner.ts`).
  static let morphSeconds = 0.65
  static let rotationSeconds = 5.0

  /// Where the loop is `elapsed` seconds after it started: its phase (a fractional frame) and its turn in degrees.
  static func state(after elapsed: Double) -> (phase: Double, degrees: Double) {
    let e = max(0, elapsed)
    let phase = (e * Double(ShapeTables.stepsPerSegment) / morphSeconds).truncatingRemainder(dividingBy: Double(ShapeTables.frameCount))
    let degrees = (e * 360 / rotationSeconds).truncatingRemainder(dividingBy: 360)
    return (phase, degrees)
  }
}

/// A busy button's spinner at its size's glyph (16 compact, 20 regular, 24 large; 14, 18, 20, 20 and 24 on the older rungs): the DOM's `--bl-btn-spinner`.
func buttonSpinnerSide(_ size: Tokens.ButtonSize) -> CGFloat {
  switch size {
  case .xs: 14
  case .compact: 16
  case .sm: 18
  case .regular, .md, .lg: 20
  case .large, .xl: 24
  }
}

#if canImport(SwiftUI)
/// One of Bloom's silhouettes as a SwiftUI shape, stretched to its frame; the circle (and a name Bloom has not) is the frame's ellipse.
public struct Silhouette: SwiftUI.Shape {
  public let name: String
  public init(_ name: String) { self.name = name }

  nonisolated public func path(in rect: CGRect) -> Path {
    guard let (segments, box) = BloomShapes.outline(name) else { return Path(ellipseIn: rect) }
    let sx = rect.width / CGFloat(box), sy = rect.height / CGFloat(box)
    func p(_ x: Double, _ y: Double) -> CGPoint { CGPoint(x: rect.minX + CGFloat(x) * sx, y: rect.minY + CGFloat(y) * sy) }
    var path = Path()
    for segment in segments {
      switch segment {
      case .move(let x, let y): path.move(to: p(x, y))
      case .line(let x, let y): path.addLine(to: p(x, y))
      case .cubic(let a, let b, let c, let d, let e, let f): path.addCurve(to: p(e, f), control1: p(a, b), control2: p(c, d))
      case .quad(let a, let b, let c, let d): path.addQuadCurve(to: p(c, d), control: p(a, b))
      case .close: path.closeSubpath()
      }
    }
    return path
  }
}

/// The spinner's outline at `phase`, filling its frame (the frame box scaled to the frame's smaller side).
struct SpinnerOutline: SwiftUI.Shape {
  var phase: Double

  nonisolated func path(in rect: CGRect) -> Path {
    let scale = min(rect.width, rect.height) / CGFloat(ShapeTables.frameBox)
    var path = Path()
    for (k, (x, y)) in SpinnerFrames.outline(at: phase).enumerated() {
      let point = CGPoint(x: rect.minX + CGFloat(x) * scale, y: rect.minY + CGFloat(y) * scale)
      if k == 0 { path.move(to: point) } else { path.addLine(to: point) }
    }
    path.closeSubpath()
    return path
  }
}

/// Bloom's spinner, the one every node draws (`ProgressView`, `SpinnerIcon`, a busy `Button`): a solid
/// shape that turns into the next shape of its loop while the whole of it slowly turns, `diameter`
/// square. Its clock starts when it appears, at the loop's first shape, upright.
public struct BloomSpinner: View {
  let diameter: CGFloat
  let color: Color
  @State private var start = Date()

  public init(diameter: CGFloat, color: Color) {
    self.diameter = diameter
    self.color = color
  }

  public var body: some View {
    TimelineView(.animation) { context in
      let state = SpinnerFrames.state(after: context.date.timeIntervalSince(start))
      SpinnerOutline(phase: state.phase)
        .fill(color)
        .rotationEffect(.degrees(state.degrees))
    }
    .frame(width: diameter, height: diameter)
    .accessibilityHidden(true)
  }
}

/// `SpinnerIcon()`: the spinner's glyph alone, 26 square unless `.size` says, in `.tint` or the subtree's ink.
public struct SpinnerIcon: View {
  var side: CGFloat = 26
  var ink: BloomColor? = nil
  @Environment(\.bloomInk) private var subtreeInk
  @Environment(\.bloomPalette) private var palette

  public init() {}

  public var body: some View {
    BloomSpinner(diameter: side, color: ink.map { palette.color($0) } ?? subtreeInk.foregroundColor(in: palette))
  }

  public func size(_ size: Tokens.IconSize) -> SpinnerIcon { self.size(size.value) }
  public func size(_ points: Double) -> SpinnerIcon { var s = self; s.side = CGFloat(points); return s }
  public func tint(_ color: BloomColor) -> SpinnerIcon { var s = self; s.ink = color; return s }
}

/// `Shape(.heart)` (BloomUI's `BloomShape`, as SwiftUI's own `Shape` is a protocol): one of Bloom's
/// silhouettes, `.size` square (40 by default). `.fill` paints it (the subtree's ink when nothing else
/// is drawn), `.stroke` draws a border inside its outline (the outline's stroke at twice the width,
/// clipped by the outline), `.image` fills it with a picture cut to it.
public struct BloomShape: View {
  let name: String
  var side: CGFloat = 40
  var paint: BloomColor? = nil
  var border: BloomColor? = nil
  var borderWidth: CGFloat = 1
  var picture: String? = nil
  var alt: String? = nil
  @Environment(\.bloomInk) private var subtreeInk
  @Environment(\.bloomPalette) private var palette

  public init(_ name: String) { self.name = name }
  public init(_ name: Tokens.ShapeName) { self.name = name.rawValue }

  public var body: some View {
    let outline = Silhouette(name)
    SwiftUI.ZStack {
      if let paint {
        outline.fill(palette.color(paint))
      } else if picture == nil && border == nil {
        outline.fill(subtreeInk.foregroundColor(in: palette))
      }
      if let picture {
        RemotePicture(source: picture, fit: .cover, placeholder: .popover).clipShape(outline)
      }
      if let border {
        outline.stroke(palette.color(border), lineWidth: borderWidth * 2).clipShape(outline)
      }
    }
    .frame(width: side, height: side)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(alt ?? "")
    .accessibilityHidden(alt == nil)
  }

  public func size(_ token: Tokens.Space) -> BloomShape { size(Double(token.value)) }
  public func size(_ points: Double) -> BloomShape { var s = self; s.side = CGFloat(points); return s }
  public func fill(_ color: BloomColor) -> BloomShape { var s = self; s.paint = color; return s }
  /// `.fill(role)` of a colour role value (a function's `ColorRole`, `chartColorRole(n)`), as `.background(role)` takes one.
  @_disfavoredOverload public func fill(_ role: Tokens.ColorRole) -> BloomShape { fill(BloomColor(stringLiteral: role.rawValue)) }
  public func stroke(_ color: BloomColor, _ width: Tokens.BorderWidth = .thin) -> BloomShape {
    var s = self; s.border = color; s.borderWidth = CGFloat(width.value ?? 1); return s
  }
  /// `.stroke(role)` of a colour role value.
  @_disfavoredOverload public func stroke(_ role: Tokens.ColorRole, _ width: Tokens.BorderWidth = .thin) -> BloomShape {
    stroke(BloomColor(stringLiteral: role.rawValue), width)
  }
  public func image(_ source: String?, _ alt: String? = nil) -> BloomShape {
    var s = self; s.picture = source; s.alt = alt; return s
  }
}
#endif
