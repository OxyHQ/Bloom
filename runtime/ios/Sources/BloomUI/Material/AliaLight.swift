// `.aliaLight()`: Alia's light, the spectrum that travels round the edge of a pill (Kotlin's AliaLight.kt, the DOM's alia-light.ts,
// the same tables: `alia_light_tables_match` reads all three). One band of colour orbits the view's outline in 4.4 s, easing from 0.68
// to 1.32 times its mean speed, and diffuses through the face of the view and into the air around it, brightest at the edge.
//
// Drawn on a Canvas over the view: the band between half a unit inside the edge and its reach outside is a stack of thin rings, each
// the spectrum's conic gradient (turned to where the light is) at the falloff's strength for its distance from the rim. It travels for
// one lap when it appears and when the person touches it, then rests and draws no frame, as on Android and the web; with Reduce Motion
// or while `paused` it rests where the web rests.
#if canImport(SwiftUI)
import SwiftUI

enum AliaSpectrum {
  /// One travelling wavelength: where it sits round the outline (a signed fraction of the perimeter), its two colours, its strength.
  struct Wavelength { let offset: Double; let dark: UInt32; let light: UInt32; let opacity: Double }

  static let light: [Wavelength] = [
    Wavelength(offset: -0.3, dark: 0xA38AC8, light: 0x8872A7, opacity: 0),
    Wavelength(offset: -0.22, dark: 0xA38AC8, light: 0x8872A7, opacity: 0.32),
    Wavelength(offset: -0.157, dark: 0xD77D99, light: 0xBD5E7F, opacity: 0.65),
    Wavelength(offset: -0.1, dark: 0xE4AC50, light: 0xBC872B, opacity: 0.89),
    Wavelength(offset: -0.048, dark: 0x70C490, light: 0x378E63, opacity: 1),
    Wavelength(offset: 0, dark: 0x45C0CB, light: 0x1398A8, opacity: 1),
    Wavelength(offset: 0.073, dark: 0x569FEC, light: 0x367EC6, opacity: 0.94),
    Wavelength(offset: 0.167, dark: 0x829BE1, light: 0x687FBC, opacity: 0.5),
    Wavelength(offset: 0.26, dark: 0x829BE1, light: 0x687FBC, opacity: 0),
  ]

  /// The signed distance to the rim, in control heights (negative inside), and how much light is there.
  static let falloff: [(Double, Double)] = [
    (-0.5, 0), (-0.36, 0.012), (-0.25, 0.055), (-0.18, 0.105), (-0.1, 0.21), (-0.055, 0.32), (-0.028, 0.44), (-0.012, 0.61),
    (0, 0.94), (0.018, 0.81), (0.055, 0.63), (0.11, 0.46), (0.19, 0.29), (0.29, 0.15), (0.41, 0.057), (0.57, 0),
  ]

  /// One lap of the light, in milliseconds.
  static let orbitMillis = 4400.0
  /// The frame the light rests at (the web's `SPECTRUM_REST_FRAME`, in 50 ms frames).
  static let restMillis = 82.0 * 50.0
  /// The falloff is measured in the height of a control, never more than this.
  static let unitCap = 44.0

  /// The light at distance `d` (in units) from the rim, by the falloff's table.
  static func strength(_ d: Double) -> Double {
    guard let first = falloff.first, let last = falloff.last, d > first.0, d < last.0 else { return 0 }
    for i in 1..<falloff.count where d <= falloff[i].0 {
      let (d0, a0) = falloff[i - 1], (d1, a1) = falloff[i]
      return a0 + (a1 - a0) * (d - d0) / (d1 - d0)
    }
    return 0
  }

  /// How far round the outline the light is, as a fraction of a lap (the web's `spectrumPhase`).
  static func turn(_ elapsed: Double) -> Double {
    let t = elapsed.truncatingRemainder(dividingBy: orbitMillis) / orbitMillis
    return t - 0.32 / (2 * .pi) * sin(2 * .pi * t)
  }

  /// The point of a rounded rectangle's outline `turn` of a lap from the top edge's start, clockwise.
  static func edgePoint(_ turn: Double, _ width: Double, _ height: Double, _ radius: Double) -> CGPoint {
    let r = min(radius, min(width, height) / 2)
    let top = width - 2 * r, side = height - 2 * r, quarter = Double.pi * r / 2
    var arc = (turn - floor(turn)) * (2 * (top + side) + 4 * quarter)
    if arc < top { return CGPoint(x: r + arc, y: 0) }
    arc -= top
    if r > 0, arc < quarter { let t = arc / r; return CGPoint(x: width - r + sin(t) * r, y: r - cos(t) * r) }
    arc -= quarter
    if arc < side { return CGPoint(x: width, y: r + arc) }
    arc -= side
    if r > 0, arc < quarter { let t = arc / r; return CGPoint(x: width - r + cos(t) * r, y: height - r + sin(t) * r) }
    arc -= quarter
    if arc < top { return CGPoint(x: width - r - arc, y: height) }
    arc -= top
    if r > 0, arc < quarter { let t = arc / r; return CGPoint(x: r - sin(t) * r, y: height - r + cos(t) * r) }
    arc -= quarter
    if arc < side { return CGPoint(x: 0, y: height - r - arc) }
    arc -= side
    guard r > 0 else { return .zero }
    let t = arc / r
    return CGPoint(x: r - cos(t) * r, y: r - sin(t) * r)
  }

  static func gradient(dark: Bool) -> Gradient {
    Gradient(stops: light.map { w in
      let c = dark ? w.dark : w.light
      let color = SwiftUI.Color(
        red: Double((c >> 16) & 0xff) / 255, green: Double((c >> 8) & 0xff) / 255, blue: Double(c & 0xff) / 255, opacity: w.opacity)
      return Gradient.Stop(color: color, location: w.offset + 0.5)
    })
  }
}

struct AliaLightModifier: ViewModifier {
  let corner: Double
  let paused: Bool
  @Environment(\.bloomPalette) private var palette
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @State private var start: Date? = nil
  @State private var from = AliaSpectrum.restMillis
  @State private var wakes = 0

  func body(content: Content) -> some View {
    let travelling = !paused && !reduceMotion
    content
      .overlay {
        GeometryReader { box in
          TimelineView(.animation(minimumInterval: 1.0 / 30, paused: !travelling || start == nil)) { timeline in
            let elapsed = elapsedAt(timeline.date)
            Canvas { context, size in draw(&context, size: size, elapsed: elapsed) }
              .frame(width: box.size.width + 2 * reach(box.size), height: box.size.height + 2 * reach(box.size))
              .offset(x: -reach(box.size), y: -reach(box.size))
          }
        }
        .allowsHitTesting(false)
        .accessibilityHidden(true)
      }
      .simultaneousGesture(TapGesture().onEnded { wake() })
      .onAppear { if travelling { wake() } }
  }

  private func reach(_ size: CGSize) -> CGFloat { ceil(min(size.height, AliaSpectrum.unitCap) * 0.58) }

  private func elapsedAt(_ date: Date) -> Double {
    guard let start else { return from }
    let passed = date.timeIntervalSince(start) * 1000
    return from + min(passed, AliaSpectrum.orbitMillis)
  }

  private func wake() {
    let now = Date()
    from = elapsedAt(now)
    start = now
    wakes += 1
  }

  private func draw(_ context: inout GraphicsContext, size: CGSize, elapsed: Double) {
    let unit = min(size.height, AliaSpectrum.unitCap)
    let pad = ceil(unit * 0.58)
    let width = size.width - 2 * pad, height = size.height - 2 * pad
    guard width > 0, height > 0, unit > 0 else { return }
    let radius = min(corner, min(width, height) / 2)
    let edge = AliaSpectrum.edgePoint(AliaSpectrum.turn(elapsed), width, height, radius)
    let center = CGPoint(x: pad + width / 2, y: pad + height / 2)
    // The spectrum's middle (offset 0, location 0.5) points at the light's place on the edge.
    let towards = atan2((edge.y + pad) - center.y, (edge.x + pad) - center.x)
    let shading = GraphicsContext.Shading.conicGradient(
      AliaSpectrum.gradient(dark: palette.scheme == .dark), center: center, angle: .radians(towards - .pi))
    // Rings from half a unit inside the edge to the reach outside, each a step of the falloff.
    let steps = 24
    let from = -0.5, to = 0.57
    let step = (to - from) / Double(steps)
    for i in 0..<steps {
      let d = from + (Double(i) + 0.5) * step
      let alpha = AliaSpectrum.strength(d)
      guard alpha > 0.004 else { continue }
      let offset = d * unit
      let rect = CGRect(x: pad - offset, y: pad - offset, width: width + 2 * offset, height: height + 2 * offset)
      guard rect.width > 0, rect.height > 0 else { continue }
      let r = max(0, min(radius + offset, min(rect.width, rect.height) / 2))
      var ring = context
      ring.opacity = alpha
      ring.stroke(Path(roundedRect: rect, cornerRadius: r, style: .circular), with: shading, lineWidth: step * unit + 0.5)
    }
  }
}

extension View {
  /// `.aliaLight(corner)`: Alia's light round the view, whose outline has `corner` (`.full`, the default, a pill). A corner written
  /// as `none` draws no light; `paused` rests it.
  @ViewBuilder public func bloomAliaLight(_ corner: Tokens.Corner? = .full, _ paused: Bool = false) -> some View {
    if let corner {
      modifier(AliaLightModifier(corner: corner.value ?? 9999, paused: paused))
    } else {
      self
    }
  }

  /// `.aliaLight(20)`: the outline's corner in points.
  public func bloomAliaLight(_ corner: Double, _ paused: Bool = false) -> some View {
    modifier(AliaLightModifier(corner: corner, paused: paused))
  }

  /// `.aliaVoice(level, speaking, speaker)`: Alia's aqua light while a voice is heard. The DOM draws it on the surface's own layer
  /// (`alia-voice.ts`); on iOS the Gemies SDK paints it in the control's decoration (`AliaLauncherPaint`), so the view is left as
  /// it is here. A speaker written as `none` is no light on every backend.
  public func bloomAliaVoice(_ level: Double = -1, _ speaking: Bool = true, _ speaker: String? = "alia") -> some View {
    self
  }
}
#endif
