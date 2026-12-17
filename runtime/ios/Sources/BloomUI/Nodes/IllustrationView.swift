// `IllustrationView(art, size:height:)` (stdlib/Bloom/Illustration.bloom): the art fitted whole and centred in a `size` square, or a
// `size` wide, `height` tall box (SVG's `xMidYMid meet`), hidden from accessibility, drawn on a Canvas as Kotlin's `illustrationCanvas` and the web's inline `<svg>`. A
// role is the theme's `primaryLight` (`surface`), `vivid`, `secondary` or `primary`.
#if canImport(SwiftUI)
import SwiftUI
import Bloom

public struct IllustrationView: View {
  let art: Illustration
  let size: Double
  let height: Double?
  @Environment(\.bloomPalette) private var palette

  public init(_ art: Illustration, size: Double, height: Double? = nil) {
    self.art = art
    self.size = size
    self.height = height
  }

  public var body: some View {
    let roles: [IllustrationRole: Int] = [
      .surface: rgb(palette.rgba("primaryLight")),
      .vivid: rgb(palette.rgba("vivid")),
      .secondary: rgb(palette.rgba("secondary")),
      .primary: rgb(palette.rgba("primary")),
    ]
    Canvas { context, canvas in
      guard art.width > 0, art.height > 0 else { return }
      let s = min(canvas.width / art.width, canvas.height / art.height)
      context.translateBy(x: (canvas.width - art.width * s) / 2, y: (canvas.height - art.height * s) / 2)
      context.scaleBy(x: s, y: s)
      for node in art.nodes { draw(node, in: &context, roles: roles) }
    }
    .frame(width: size, height: height ?? size)
    .accessibilityHidden(true)
  }

  private func rgb(_ c: BloomRGBA) -> Int {
    func byte(_ v: Double) -> Int { min(255, max(0, Int((v * 255).rounded()))) }
    return (byte(c.red) << 16) | (byte(c.green) << 8) | byte(c.blue)
  }

  private func draw(_ node: IllustrationNode, in context: inout GraphicsContext, roles: [IllustrationRole: Int]) {
    switch node {
    case .path(let p):
      var c = context
      if let t = p.transform { c.concatenate(affine(t)) }
      let path = IllustrationView.path(p.d)
      if let fill = p.fill { c.fill(path, with: shading(fill, roles)) }
      if let stroke = p.stroke {
        c.stroke(path, with: shading(stroke.paint, roles), style: StrokeStyle(lineWidth: stroke.width, lineJoin: .round))
      }
    case .group(let g):
      var c = context
      if let t = g.transform { c.concatenate(affine(t)) }
      if !g.clip.isEmpty {
        var clip = Path()
        for d in g.clip { clip.addPath(IllustrationView.path(d)) }
        c.clip(to: clip)
      }
      for child in g.children { draw(child, in: &c, roles: roles) }
    }
  }

  private func affine(_ t: IllustrationTransform) -> CGAffineTransform {
    CGAffineTransform(a: t.a, b: t.b, c: t.c, d: t.d, tx: t.e, ty: t.f)
  }

  private func color(_ c: IllustrationColor, _ roles: [IllustrationRole: Int]) -> SwiftUI.Color {
    guard let v = illustrationBlend(c.hex, c.role.flatMap { roles[$0] }, c.strength) else { return .black }
    return SwiftUI.Color(red: Double((v >> 16) & 0xff) / 255, green: Double((v >> 8) & 0xff) / 255, blue: Double(v & 0xff) / 255)
  }

  private func shading(_ paint: IllustrationPaint, _ roles: [IllustrationRole: Int]) -> GraphicsContext.Shading {
    switch paint {
    case .solid(let c):
      return .color(color(c, roles))
    case .linear(let x1, let y1, let x2, let y2, let stops):
      // SVG clamps each stop's offset to [0, 1] and to at least the one before it.
      var last = 0.0
      let gradientStops = stops.map { stop -> Gradient.Stop in
        last = max(last, min(1, max(0, stop.offset)))
        return Gradient.Stop(color: color(stop.color, roles), location: last)
      }
      switch gradientStops.count {
      case 0: return .color(.clear)
      case 1: return .color(gradientStops[0].color)
      default:
        return .linearGradient(Gradient(stops: gradientStops), startPoint: CGPoint(x: x1, y: y1), endPoint: CGPoint(x: x2, y: y2))
      }
    }
  }

  /// SVG path data as a path in the art's own units.
  static func path(_ d: String) -> Path {
    var path = Path()
    for segment in SVGPath.parse(d) {
      switch segment {
      case .move(let x, let y): path.move(to: CGPoint(x: x, y: y))
      case .line(let x, let y): path.addLine(to: CGPoint(x: x, y: y))
      case .cubic(let a, let b, let c, let d, let e, let f):
        path.addCurve(to: CGPoint(x: e, y: f), control1: CGPoint(x: a, y: b), control2: CGPoint(x: c, y: d))
      case .quad(let a, let b, let c, let d):
        path.addQuadCurve(to: CGPoint(x: c, y: d), control: CGPoint(x: a, y: b))
      case .close: path.closeSubpath()
      }
    }
    return path
  }
}
#endif
