// Oxy's account nodes on SwiftUI: `FollowButton`, `SocialButton`, `QRCodeView` (with the `QRCode` it draws) and
// `SubscriptionPlans`, ported from Android's `Views.kt` (FollowButton), `SocialButton.kt` with `SocialBrands.kt`,
// `stdlib/Bloom/QRCode.bloom` and `SubscriptionPlans.kt`, cross-checked with the DOM's `follow-button.ts`, `social-button.ts` and
// `subscription-plans.ts`. Everything pressable is Bloom's `Button` (ADR 0015).
#if canImport(SwiftUI)
import SwiftUI
import Bloom
#if canImport(CoreImage)
import CoreImage
#endif

// ---- QRCode / QRCodeView ---------------------------------------------------------------------

/// How much of a code may be damaged and still read: about 7 %, 15 %, 25 % or 30 % of it (`QRErrorCorrection` of
/// `stdlib/Bloom/QRCode.bloom`). More correction makes a larger code for the same text.
public enum QRErrorCorrection: String, Sendable, CaseIterable {
  case low
  case medium
  case quartile
  case high

  /// CoreImage's `inputCorrectionLevel`.
  var coreImageLevel: String {
    switch self {
    case .low: "L"
    case .medium: "M"
    case .quartile: "Q"
    case .high: "H"
    }
  }
}

/// A QR code's modules, row by row (`QRCode` of `stdlib/Bloom/QRCode.bloom`): the text's UTF-8 bytes in byte mode, the smallest
/// version that holds them at the chosen correction. Encoded by CoreImage's `CIQRCodeGenerator` (ISO/IEC 18004, the same
/// structure as Bloom's own encoder; the mask CoreImage picks may differ, the text read is the same).
public struct QRCode: Equatable, Hashable, Sendable {
  /// Modules per side (21 for version 1, 4 more for each version after it).
  public let size: Int
  /// `modules[row][column]`, `true` for a dark module.
  public let modules: [[Bool]]

  public init(size: Int, modules: [[Bool]]) {
    self.size = size
    self.modules = modules
  }

  /// Whether the module at `row`, `column` is dark (`false` outside the code).
  public func isDark(row: Int, column: Int) -> Bool {
    if row < 0 || column < 0 || row >= size || column >= size { return false }
    return modules[row][column]
  }

  /// The code of `text` (its UTF-8 bytes) at `correction`, or `nil` when it does not fit version 40.
  public static func encode(_ text: String, correction: QRErrorCorrection = .medium) -> QRCode? {
    #if canImport(CoreImage)
    guard let modules = QRCodeCoreImage.modules(Data(text.utf8), level: correction.coreImageLevel) else { return nil }
    return QRCode(size: modules.count, modules: modules)
    #else
    return nil
    #endif
  }

  /// One horizontal run of dark modules: what `QRCodeView` fills as one rectangle.
  struct DarkRun: Equatable, Sendable {
    let row: Int
    let column: Int
    let length: Int
  }

  /// The dark modules as runs along each row, top to bottom.
  var darkRuns: [DarkRun] {
    var runs: [DarkRun] = []
    for row in 0..<size {
      var column = 0
      while column < size {
        guard isDark(row: row, column: column) else { column += 1; continue }
        let start = column
        while column < size && isDark(row: row, column: column) { column += 1 }
        runs.append(DarkRun(row: row, column: start, length: column - start))
      }
    }
    return runs
  }
}

#if canImport(CoreImage)
/// `CIQRCodeGenerator`'s image read back as modules: one pixel a module, its quiet zone trimmed to the code's bounds (the three
/// finder patterns reach every edge).
enum QRCodeCoreImage {
  /// CoreImage's contexts are thread-safe; one serves every encode.
  static let context = CIContext(options: [.workingColorSpace: NSNull(), .outputColorSpace: NSNull()])

  static func modules(_ bytes: Data, level: String) -> [[Bool]]? {
    guard let filter = CIFilter(name: "CIQRCodeGenerator") else { return nil }
    filter.setValue(bytes, forKey: "inputMessage")
    filter.setValue(level, forKey: "inputCorrectionLevel")
    guard let image = filter.outputImage else { return nil }
    let extent = image.extent.integral
    let width = Int(extent.width), height = Int(extent.height)
    guard width > 0, height > 0 else { return nil }
    var pixels = [UInt8](repeating: 255, count: width * height * 4)
    context.render(image, toBitmap: &pixels, rowBytes: width * 4, bounds: extent, format: .RGBA8, colorSpace: nil)
    return trimmed(pixels, width: width, height: height)
  }

  /// The dark pixels' bounding square as modules (dark below half intensity), the right way up.
  static func trimmed(_ pixels: [UInt8], width: Int, height: Int) -> [[Bool]]? {
    func dark(_ x: Int, _ y: Int) -> Bool { pixels[(y * width + x) * 4] < 128 }
    var minX = width, minY = height, maxX = -1, maxY = -1
    for y in 0..<height {
      for x in 0..<width where dark(x, y) {
        minX = min(minX, x); maxX = max(maxX, x); minY = min(minY, y); maxY = max(maxY, y)
      }
    }
    let size = maxX - minX + 1
    guard maxX >= 0, size == maxY - minY + 1, size >= 21 else { return nil }
    var modules = (0..<size).map { row in (0..<size).map { column in dark(minX + column, minY + row) } }
    // Rows come top first; were they bottom first, the finder would sit at the bottom right instead of the top right.
    if !hasFinder(modules, row: 0, column: size - 7) && hasFinder(modules, row: size - 7, column: size - 7) {
      modules.reverse()
    }
    return modules
  }

  /// A finder pattern (7 × 7: a dark ring, a light ring, a dark 3 × 3) at `row`, `column`.
  static func hasFinder(_ modules: [[Bool]], row: Int, column: Int) -> Bool {
    guard row >= 0, column >= 0, row + 7 <= modules.count, column + 7 <= modules.count else { return false }
    for r in 0..<7 {
      for c in 0..<7 {
        let ring = max(abs(r - 3), abs(c - 3))
        if modules[row + r][column + c] != (ring != 2) { return false }
      }
    }
    return true
  }
}
#endif

/// A `QRCode` drawn as square modules, `moduleSize` points each, black on white whatever the theme (scan reliability over
/// theming, as Bloom's view says), with a quiet zone of four modules around it: `(size + 8) × moduleSize` square. The dark
/// modules are filled without antialiasing, so their edges stay crisp at any size.
/// How a `QRCodeView` draws its modules (QRCode.bloom's `QRStyle`).
public enum QRStyle: Sendable, Hashable {
  /// Square modules, black on white whatever the theme, with a quiet zone of four modules.
  case plate
  /// Round dots and rounded finder squares in the theme's text colour on `fill`, with a quiet zone of one module.
  case dots
}

/// QRCode.bloom's `QRCodeView`: a `QRCode` drawn as rows of modules, `moduleSize` points each, in `style`. `plate` (the default) is black
/// squares on white with a quiet zone of four modules (`(size + 8) * moduleSize` wide); `dots` is the theme's round dots on `fill` with a
/// quiet zone of one module (`(size + 2) * moduleSize` wide), each dot a tenth of a module from the next, and the three finders rounded
/// rings around rounded squares, their corners the tokens QRCode.bloom picks (`qrFinderCorner`).
public struct QRCodeView: View {
  public let code: QRCode
  public var moduleSize: Double = 4
  public var style: QRStyle = .plate
  /// What `dots` is drawn on, and the ring inside each finder: the surface the code is on by default. `plate` is always white.
  public var fill: BloomColor = BloomColor(.surfaceFill)

  public init(code: QRCode, moduleSize: Double = 4, style: QRStyle = .plate, fill: BloomColor = BloomColor(.surfaceFill)) {
    self.code = code
    self.moduleSize = moduleSize
    self.style = style
    self.fill = fill
  }

  /// The view's side in points.
  static func side(_ code: QRCode, moduleSize: Double, style: QRStyle = .plate) -> Double {
    Double(code.size + (style == .dots ? 2 : 8)) * moduleSize
  }

  /// QRCode.bloom's `qrFinderCorner`: a finder's corner token for a radius.
  static func finderCorner(_ radius: Double) -> Double {
    let token: Tokens.Corner = radius < 3 ? .xxs : radius < 6 ? .xs : radius < 10 ? .sm : radius < 14 ? .md : radius < 18 ? .lg : .xl
    return token.value ?? 0
  }

  /// Whether the module is part of a finder (the 7 × 7 squares at three corners), which `dots` draws whole.
  static func inFinder(_ code: QRCode, row: Int, column: Int) -> Bool {
    let far = code.size - 7
    return (row < 7 && column < 7) || (row < 7 && column >= far) || (row >= far && column < 7)
  }

  public var body: some View {
    let side = CGFloat(Self.side(code, moduleSize: moduleSize, style: style))
    if style == .dots {
      dotsBody(side: side)
    } else {
      plateBody(side: side)
    }
  }

  private func plateBody(side: CGFloat) -> some View {
    let runs = code.darkRuns
    let modulesAcross = CGFloat(code.size + 8)
    return Canvas(opaque: true) { context, size in
      context.fill(Path(CGRect(origin: .zero, size: size)), with: .color(.white))
      let module = size.width / modulesAcross
      var dark = Path()
      for run in runs {
        dark.addRect(CGRect(
          x: CGFloat(run.column + 4) * module, y: CGFloat(run.row + 4) * module,
          width: CGFloat(run.length) * module, height: module))
      }
      context.fill(dark, with: .color(.black), style: FillStyle(antialiased: false))
    }
    .frame(width: side, height: side)
  }

  private func dotsBody(side: CGFloat) -> some View {
    let code = code
    let m = CGFloat(moduleSize)
    let gap = m * 0.1
    let outer = CGFloat(Self.finderCorner(moduleSize * 2.2))
    let middle = CGFloat(Self.finderCorner(moduleSize * 1.4))
    let inner = CGFloat(Self.finderCorner(moduleSize * 0.8))
    return Canvas { context, _ in
      var ink = Path()
      for row in 0..<code.size {
        for column in 0..<code.size where code.isDark(row: row, column: column) && !Self.inFinder(code, row: row, column: column) {
          ink.addEllipse(in: CGRect(x: CGFloat(column + 1) * m + gap / 2, y: CGFloat(row + 1) * m + gap / 2, width: m - gap, height: m - gap))
        }
      }
      // Each finder: a ring (the outer square less the one inside it, `fill` showing through) and the square in its middle.
      var rings = Path()
      for (row, column) in [(0, 0), (0, code.size - 7), (code.size - 7, 0)] {
        let x = CGFloat(column + 1) * m + gap / 2
        let y = CGFloat(row + 1) * m + gap / 2
        let ring = CGRect(x: x, y: y, width: 7 * m - gap, height: 7 * m - gap)
        rings.addRoundedRect(in: ring, cornerSize: CGSize(width: outer, height: outer))
        rings.addRoundedRect(in: ring.insetBy(dx: m, dy: m), cornerSize: CGSize(width: middle, height: middle))
        ink.addRoundedRect(in: ring.insetBy(dx: 2 * m, dy: 2 * m), cornerSize: CGSize(width: inner, height: inner))
      }
      context.fill(rings, with: .foreground, style: FillStyle(eoFill: true))
      context.fill(ink, with: .foreground)
    }
    .frame(width: side, height: side)
    .bloomForeground(BloomColor(.foreground))
    .bloomBackground(fill)
  }
}

// ---- FollowButton ----------------------------------------------------------------------------

/// `FollowButton($following, { label:, followingLabel:, accessibilityLabel:, accessibilityHint:, disabled: })`'s record.
public struct FollowButtonOptions: BloomOptions {
  public var label: String = "Follow"
  public var followingLabel: String = "Following"
  public var accessibilityLabel: String? = nil
  public var accessibilityHint: String? = nil
  public var disabled: Bool = false

  public init() {}
}

/// `FollowButton($following, { … })` (the old kit's `media-header` FollowButton, Android's in `Views.kt`, the DOM's
/// `follow-button.ts`): a toggle on Bloom's `Button`, so it presses, disables and paints as every button does.
///
/// - labels: both laid out in one cell, so it is the longer one's width and never jumps as it toggles; the one shown slides in
///   8 and fades over 180 ms (ease-out), the other slides out; no motion under reduced motion. `body` semibold at every size.
/// - paint: the one Button base: Follow the style and tint given (`solid` and `action` at `sm` by default, the glass in the theme's
///   tertiary, its label the tertiary's own ink), Following the neutral glass (`glass`, `neutral`), as Edit Profile is.
/// - press: writes the binding's opposite; a disabled or loading one takes none (loading draws the Button's spinner).
/// - VoiceOver: a toggle, selected while following, named by `accessibilityLabel` (else the label shown), with its hint.
public struct FollowButton: View {
  @Binding var following: Bool
  var options: FollowButtonOptions
  var appearance: Tokens.Appearance = .solid
  var tone: Tokens.Tone = .action
  var side: Tokens.FollowButtonSize = .sm
  var isLoading = false
  var buttonMaterial: Tokens.ButtonMaterial = .surface
  var glyphsOnly = false

  public init(_ following: Binding<Bool>, _ options: FollowButtonOptions = FollowButtonOptions()) {
    self._following = following
    self.options = options
  }

  /// The Button's style, tint and size for the follow button's.
  static func buttonStyle(_ appearance: Tokens.Appearance) -> Tokens.ButtonStyle {
    Tokens.ButtonStyle(rawValue: appearance.rawValue) ?? .solid
  }
  static func buttonTint(_ tone: Tokens.Tone) -> Tokens.ButtonTint {
    Tokens.ButtonTint(rawValue: tone.rawValue) ?? .action
  }
  /// The Button's three sizes (ADR 0015), so a Follow stands as high as the Buttons beside it: sm compact, md regular, lg large.
  static func buttonSize(_ size: Tokens.FollowButtonSize) -> Tokens.ButtonSize {
    switch size {
    case .sm: .compact
    case .md: .regular
    case .lg: .large
    }
  }

  /// What VoiceOver reads: the record's `accessibilityLabel`, else the label shown.
  static func accessibleName(_ options: FollowButtonOptions, following: Bool) -> String {
    if let name = options.accessibilityLabel, !name.isEmpty { return name }
    return following ? options.followingLabel : options.label
  }

  public var body: some View {
    let on = following
    let inert = options.disabled || isLoading
    let binding = $following
    let button: Button<FollowLabelStack> = Button(FollowLabelStack(idle: options.label, active: options.followingLabel, on: on))
      .style(on ? .glass : Self.buttonStyle(appearance))
      .tint(on ? .neutral : Self.buttonTint(tone))
      .size(Self.buttonSize(side))
      .loading(isLoading)
      .iconOnly(glyphsOnly)
      .bloomDisabled(options.disabled)
      .bloomLabel(Self.accessibleName(options, following: on))
      .bloomOnPress { if !inert { binding.wrappedValue = !on } }
    return button
      .accessibilityHint(options.accessibilityHint ?? "")
      .accessibilityAddTraits(on ? [.isToggle, .isSelected] : [.isToggle])
  }

  public func style(_ value: Tokens.Appearance) -> Self { var b = self; b.appearance = value; return b }
  public func tint(_ value: Tokens.Tone) -> Self { var b = self; b.tone = value; return b }
  public func size(_ value: Tokens.FollowButtonSize) -> Self { var b = self; b.side = value; return b }
  public func loading(_ value: Bool = true) -> Self { var b = self; b.isLoading = value; return b }
  /// `.material(…)`: the shared Button's material. SwiftUI's Button draws its style's material (ADR 0015), so this is kept for
  /// the chain and changes nothing yet.
  public func material(_ value: Tokens.ButtonMaterial) -> Self { var b = self; b.buttonMaterial = value; return b }
  /// `.iconOnly()`: the Button's own icon-only geometry (a circle of its height), under the same accessible name.
  public func iconOnly(_ value: Bool = true) -> Self { var b = self; b.glyphsOnly = value; return b }
  /// `.disabled(x)` after the record: the same as its `disabled`.
  public func bloomDisabled(_ value: Bool = true) -> Self { var b = self; b.options.disabled = value; return b }
}

/// The follow button's two labels in one cell (the longer one's width, 24 high and clipped), the one shown slid in and opaque.
struct FollowLabelStack: View {
  let idle: String
  let active: String
  let on: Bool
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  /// The slide (points) and the fade (seconds), as Android's and the DOM's.
  static let slide: CGFloat = 8
  static let duration = 0.18

  var body: some View {
    SwiftUI.ZStack {
      Text(idle).bloomFont(.body).bloomWeight(.semibold).lines(1)
        .fixedSize()
        .opacity(on ? 0 : 1)
        .offset(y: on ? -Self.slide : 0)
      Text(active).bloomFont(.body).bloomWeight(.semibold).lines(1)
        .fixedSize()
        .opacity(on ? 1 : 0)
        .offset(y: on ? 0 : Self.slide)
    }
    .frame(height: 24)
    .clipped()
    .animation(reduceMotion ? nil : .easeOut(duration: Self.duration), value: on)
  }
}

// ---- SocialButton ----------------------------------------------------------------------------

/// `SocialButton("oxy", title)` (Android's `SocialButton.kt`, the DOM's `social-button.ts`): a provider's sign-in button, the
/// provider's mark and "Continue with Oxy" on Bloom's Button (36 high at `md`, 12 in from each side; 32 and 10 at `sm`), 300 wide
/// at `md` and 250 at `sm`, the mark 18 or 16 and 8 from the label.
///
/// - `colorful`: filled with the provider's colour, its mark and label white; a provider with none (Google, Oxy) is the accent.
/// - `black`: the same in near-black.
/// - `white`: the outlined neutral button with the provider's full-colour mark (a one-colour mark in its colour where it has none).
///
/// Oxy's mark is two-tone: the mark in the glyph's colour, its letters in the button's fill (white on the outlined one).
public struct SocialButton: View {
  let brand: String
  let title: String?
  var side: Tokens.SocialButtonSize = .md
  var look: Tokens.SocialButtonStyle = .colorful
  var verb: Tokens.SocialIntent = .continue
  var circle = false
  var spans = false
  var href: String? = nil
  var isDisabled = false
  var press: (@MainActor () -> Void)? = nil
  @Environment(\.openURL) private var openURL

  public init(_ brand: String, _ title: String? = nil) {
    self.brand = brand
    self.title = title
  }

  /// The intent's phrase with the provider's name ("Continue with Oxy").
  static func phrase(_ intent: Tokens.SocialIntent, brand name: String) -> String {
    switch intent {
    case .continue: "Continue with \(name)"
    case .signIn: "Sign in with \(name)"
    case .signUp: "Sign up with \(name)"
    }
  }

  /// The button's fill (`nil`: the outlined button), its label's ink, its mark's ink and Oxy's letters.
  struct Paint: Equatable {
    let body: BloomColor?
    let ink: BloomColor
    let mark: BloomColor
    let letters: BloomColor
  }

  static func paint(brand: String, style: Tokens.SocialButtonStyle) -> Paint {
    let fill = SocialBrandData.providers[brand]?.brand.map(socialBrandColor)
    let outlined = style == .white
    let body: BloomColor? = outlined ? nil : (style == .black ? BloomColor(hex: "#0A0A0A") : (fill ?? BloomColor(.primary)))
    let ink: BloomColor = outlined
      ? BloomColor(.foreground)
      : ((style == .black || fill != nil) ? BloomColor(.white) : BloomColor(.onPrimary))
    return Paint(
      body: body,
      ink: ink,
      mark: outlined ? (fill ?? BloomColor(.primary)) : ink,
      letters: outlined ? BloomColor(.white) : (body ?? BloomColor(.primary))
    )
  }

  public var body: some View {
    let provider = SocialBrandData.providers[brand]
    let small = side == .sm
    let label = title ?? Self.phrase(verb, brand: provider?.label ?? brand)
    let outlined = look == .white
    let paint = Self.paint(brand: brand, style: look)
    let face = SocialButtonFace(
      brand: brand, glyph: small ? 16 : 18, outlined: outlined, mark: paint.mark, letters: paint.letters,
      label: circle ? nil : label)
    var button: Button<SocialButtonFace> = Button(face)
      .style(outlined ? .outline : .solid)
      .size(small ? .sm : .md)
      .bloomDisabled(isDisabled)
    if let fill = paint.body { button = button.colors(fill, paint.ink) } else { button = button.bloomForeground(paint.ink) }
    if circle {
      button = button.iconOnly().bloomLabel(label)
    } else if spans {
      button = button.fullWidth()
    } else {
      let width: Double = small ? 250 : 300
      button = button.bloomFrame(width: width, height: nil)
    }
    // A press of its own, then the link (an OAuth start is a navigation).
    if press != nil || href != nil {
      let tap = press, link = href, open = openURL
      button = button.bloomOnPress {
        tap?()
        if let link, let url = URL(string: link) { open(url) }
      }
    }
    return button
  }

  public func size(_ value: Tokens.SocialButtonSize) -> Self { var b = self; b.side = value; return b }
  public func style(_ value: Tokens.SocialButtonStyle) -> Self { var b = self; b.look = value; return b }
  public func intent(_ value: Tokens.SocialIntent) -> Self { var b = self; b.verb = value; return b }
  /// `.iconOnly()`: a circle with the mark alone; its title becomes its name.
  public func iconOnly(_ value: Bool = true) -> Self { var b = self; b.circle = value; return b }
  /// `.fullWidth()`: it fills its container instead of its fixed width.
  public func fullWidth(_ value: Bool = true) -> Self { var b = self; b.spans = value; return b }
  /// `.link(href)`: opened after its press.
  public func link(_ value: String) -> Self { var b = self; b.href = value; return b }
  public func disabled(_ value: Bool = true) -> Self { var b = self; b.isDisabled = value; return b }
  public func bloomDisabled(_ value: Bool = true) -> Self { disabled(value) }
  /// `.onPress { … }`: the Button's press (the chain's press is its own, never a tap around it).
  public func bloomOnPress(_ action: @escaping @MainActor () -> Void) -> Self { var b = self; b.press = action; return b }
}

/// A provider's colour (`0xAARRGGBB`) as a literal colour.
func socialBrandColor(_ argb: UInt32) -> BloomColor {
  BloomColor(
    red: Double((argb >> 16) & 0xFF) / 255, green: Double((argb >> 8) & 0xFF) / 255, blue: Double(argb & 0xFF) / 255,
    opacity: Double((argb >> 24) & 0xFF) / 255)
}

/// What a social button holds: the mark, then its label (none for an icon-only one), 8 apart.
struct SocialButtonFace: View {
  let brand: String
  let glyph: CGFloat
  let outlined: Bool
  let mark: BloomColor
  let letters: BloomColor
  let label: String?

  var body: some View {
    SwiftUI.HStack(spacing: 8) {
      SocialMarkView(brand: brand, side: glyph, outlined: outlined, ink: mark, letters: letters)
      if let label { Text(label).lines(1) }
    }
  }
}

/// The provider's mark at `side`: Oxy's two-tone one, the full-colour one on the outlined button, else the one-colour glyph in
/// `ink`. Apple's, GitHub's and X's black marks are drawn white on a dark theme.
struct SocialMarkView: View {
  let brand: String
  let side: CGFloat
  let outlined: Bool
  let ink: BloomColor
  let letters: BloomColor
  @Environment(\.bloomPalette) private var palette

  var body: some View {
    let inkColor = palette.color(ink)
    let lettersColor = palette.color(letters)
    let dark = palette.scheme == .dark
    let brand = self.brand, outlined = self.outlined
    Canvas { context, size in
      SocialMarkPainter.draw(brand, in: &context, size: size, outlined: outlined, ink: inkColor, letters: lettersColor, dark: dark)
    }
    .frame(width: side, height: side)
    .accessibilityHidden(true)
  }
}

enum SocialMarkPainter {
  /// The marks drawn white on a dark theme (black marks that would vanish on it).
  static let invertedOnDark: Set<String> = ["apple", "github", "x"]

  static func draw(
    _ brand: String, in context: inout GraphicsContext, size: CGSize, outlined: Bool, ink: SwiftUI.Color,
    letters: SwiftUI.Color, dark: Bool
  ) {
    let cache = SocialMarkPathCache.shared
    if brand == "oxy" {
      fit(&context, size, viewBox(SocialBrandData.oxyViewBox))
      context.fill(cache.path("oxy.outer", SocialBrandData.oxyOuter), with: .color(ink))
      var inner = context
      inner.translateBy(x: 465, y: 188)
      inner.clip(to: Path(CGRect(x: 0, y: 0, width: 1427, height: 1151)))
      inner.fill(cache.path("oxy.inner", SocialBrandData.oxyInner), with: .color(ink))
      inner.fill(cache.path("oxy.letters", SocialBrandData.oxyLetters), with: .color(letters))
      return
    }
    if outlined, let logo = SocialBrandData.colorLogos[brand] {
      let inverted = dark && invertedOnDark.contains(brand)
      fit(&context, size, viewBox(logo.viewBox))
      for (index, node) in logo.nodes.enumerated() {
        if let d = node.d {
          let path = cache.path("\(brand).logo.\(index)", d)
          if inverted {
            context.fill(path, with: .color(.white))
          } else if let id = node.gradient, let gradient = logo.gradients.first(where: { $0.id == id }) {
            let b = path.boundingRect
            context.fill(path, with: .linearGradient(
              Gradient(stops: gradient.stops.map { Gradient.Stop(color: argbColor($0.argb), location: $0.at) }),
              startPoint: CGPoint(x: b.minX + gradient.x1 * b.width, y: b.minY + gradient.y1 * b.height),
              endPoint: CGPoint(x: b.minX + gradient.x2 * b.width, y: b.minY + gradient.y2 * b.height)))
          } else {
            context.fill(path, with: .color(argbColor(node.fill)))
          }
        } else if let c = node.circle, c.count == 3 {
          context.fill(Path(ellipseIn: CGRect(x: c[0] - c[2], y: c[1] - c[2], width: c[2] * 2, height: c[2] * 2)), with: .color(argbColor(node.fill)))
        }
      }
      return
    }
    guard let provider = SocialBrandData.providers[brand] else { return }
    fit(&context, size, viewBox(provider.viewBox))
    context.fill(cache.path("\(brand).glyph", provider.path), with: .color(ink))
  }

  /// A view box's four numbers (`min-x min-y width height`), else 24 units square.
  static func viewBox(_ text: String) -> [Double] {
    let parts = text.split(whereSeparator: { $0 == " " || $0 == "," }).compactMap { Double($0) }
    return parts.count == 4 && parts[2] > 0 && parts[3] > 0 ? parts : [0, 0, 24, 24]
  }

  /// The context in `box`'s coordinates, scaled to fit `size` and centred, as an `<svg>` draws.
  static func fit(_ context: inout GraphicsContext, _ size: CGSize, _ box: [Double]) {
    let s = min(size.width / box[2], size.height / box[3])
    context.translateBy(x: (size.width - box[2] * s) / 2 - box[0] * s, y: (size.height - box[3] * s) / 2 - box[1] * s)
    context.scaleBy(x: s, y: s)
  }

  static func argbColor(_ argb: UInt32) -> SwiftUI.Color {
    SwiftUI.Color(
      .sRGB, red: Double((argb >> 16) & 0xFF) / 255, green: Double((argb >> 8) & 0xFF) / 255, blue: Double(argb & 0xFF) / 255,
      opacity: Double((argb >> 24) & 0xFF) / 255)
  }
}

/// The marks' paths, parsed once each.
final class SocialMarkPathCache: @unchecked Sendable {
  static let shared = SocialMarkPathCache()
  private let lock = NSLock()
  private var paths: [String: Path] = [:]

  func path(_ key: String, _ d: String) -> Path {
    lock.lock()
    defer { lock.unlock() }
    if let hit = paths[key] { return hit }
    let built = Self.build(d)
    paths[key] = built
    return built
  }

  static func build(_ d: String) -> Path {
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

// ---- SubscriptionPlans -----------------------------------------------------------------------

/// One thing a plan gives: its title, its line, and a decorative icon.
public struct SubscriptionBenefit {
  public var id: String
  public var title: String
  public var description: String?
  public var icon: AnyView?

  public init(id: String, title: String, description: String? = nil, icon: AnyView? = nil) {
    self.id = id
    self.title = title
    self.description = description
    self.icon = icon
  }
}

/// A plan the selector offers: worded (`price`) or an amount of a currency with its period and description.
public struct SubscriptionPlan {
  public var id: String
  public var label: String
  public var heroTitle: AnyView?
  public var subtitle: String?
  public var price: String?
  public var amount: Double?
  public var currency: String?
  public var locale: String?
  public var suffix: String?
  public var priceDescription: String?
  public var benefits: [SubscriptionBenefit]
  public var disabled: Bool

  public init(
    id: String, label: String, subtitle: String? = nil, price: String? = nil, amount: Double? = nil, currency: String? = nil,
    locale: String? = nil, suffix: String? = nil, priceDescription: String? = nil, benefits: [SubscriptionBenefit] = [],
    disabled: Bool = false, heroTitle: AnyView? = nil
  ) {
    self.id = id
    self.label = label
    self.heroTitle = heroTitle
    self.subtitle = subtitle
    self.price = price
    self.amount = amount
    self.currency = currency
    self.locale = locale
    self.suffix = suffix
    self.priceDescription = priceDescription
    self.benefits = benefits
    self.disabled = disabled
  }

  /// A plan from the app's own struct (`OnePlanCard`), each field read by its name as Android's emitter takes them (`id`, `label`,
  /// `subtitle`, `price`, `amount`, `currency`, `locale`, `suffix`, `priceDescription`, `disabled`, and `benefits`: structs with
  /// `id`, `title`, `description`, `icon`); a `SubscriptionPlan` is itself. `nil` without an `id` and a `label`.
  @MainActor public static func from(_ value: Any) -> SubscriptionPlan? {
    if let plan = value as? SubscriptionPlan { return plan }
    let fields = subscriptionFields(value)
    guard let id = fields["id"].flatMap(subscriptionString), let label = fields["label"].flatMap(subscriptionString) else {
      return nil
    }
    var benefits: [SubscriptionBenefit] = []
    if let list = fields["benefits"].flatMap(subscriptionUnwrapped) {
      for element in Mirror(reflecting: list).children {
        if let benefit = SubscriptionBenefit.from(element.value) { benefits.append(benefit) }
      }
    }
    return SubscriptionPlan(
      id: id,
      label: label,
      subtitle: fields["subtitle"].flatMap(subscriptionString),
      price: fields["price"].flatMap(subscriptionString),
      amount: fields["amount"].flatMap(subscriptionNumber),
      currency: fields["currency"].flatMap(subscriptionString),
      locale: fields["locale"].flatMap(subscriptionString),
      suffix: fields["suffix"].flatMap(subscriptionString),
      priceDescription: fields["priceDescription"].flatMap(subscriptionString),
      benefits: benefits,
      disabled: fields["disabled"].flatMap(subscriptionUnwrapped).flatMap { $0 as? Bool } ?? false,
      heroTitle: fields["heroTitle"].flatMap(subscriptionView)
    )
  }
}

extension SubscriptionBenefit {
  /// A benefit from the app's own struct (`id`, `title`, `description`, `icon`: a view), or itself.
  @MainActor public static func from(_ value: Any) -> SubscriptionBenefit? {
    if let benefit = value as? SubscriptionBenefit { return benefit }
    let fields = subscriptionFields(value)
    guard let id = fields["id"].flatMap(subscriptionString), let title = fields["title"].flatMap(subscriptionString) else {
      return nil
    }
    let icon = fields["icon"].flatMap(subscriptionView)
    return SubscriptionBenefit(id: id, title: title, description: fields["description"].flatMap(subscriptionString), icon: icon)
  }
}

/// A struct's stored properties by name.
private func subscriptionFields(_ value: Any) -> [String: Any] {
  var fields: [String: Any] = [:]
  for child in Mirror(reflecting: value).children {
    if let label = child.label, fields[label] == nil { fields[label] = child.value }
  }
  return fields
}

/// The value inside any optionals, `nil` for none.
private func subscriptionUnwrapped(_ value: Any) -> Any? {
  let mirror = Mirror(reflecting: value)
  guard mirror.displayStyle == .optional else { return value }
  guard let inner = mirror.children.first?.value else { return nil }
  return subscriptionUnwrapped(inner)
}

@MainActor private func subscriptionView(_ value: Any) -> AnyView? {
  guard let view = subscriptionUnwrapped(value) as? any View else { return nil }
  return AnyView(view)
}

private func subscriptionString(_ value: Any) -> String? {
  subscriptionUnwrapped(value) as? String
}

private func subscriptionNumber(_ value: Any) -> Double? {
  switch subscriptionUnwrapped(value) {
  case let v as Double: v
  case let v as Float: Double(v)
  case let v as Int: Double(v)
  case let v as Int64: Double(v)
  case let v as CGFloat: Double(v)
  default: nil
  }
}

/// A button the body draws: the purchase action, or the more-benefits link (`{ label, onPress, disabled, loading }`).
public struct SubscriptionAction: BloomOptions {
  public var label: String = ""
  public var onPress: (@MainActor () -> Void)? = nil
  public var disabled: Bool = false
  public var loading: Bool = false

  public init() {}

  public init(label: String, onPress: (@MainActor () -> Void)? = nil, disabled: Bool = false, loading: Bool = false) {
    self.label = label
    self.onPress = onPress
    self.disabled = disabled
    self.loading = loading
  }
}

/// `SubscriptionPlans($plan, { … })`'s record. `plans` takes the app's own structs as they are (`SubscriptionPlan.from` reads
/// them by field name) or `SubscriptionPlan`s.
public struct SubscriptionPlansOptions: BloomOptions {
  public var productName: String = ""
  public var plans: [Any] = []
  public var selectorLabel: String? = nil
  public var heroBackground: AnyView? = nil
  public var heroBackgroundHeight: Double = 260
  public var controls: AnyView? = nil
  public var primaryAction: SubscriptionAction? = nil
  public var moreBenefits: SubscriptionAction? = nil
  public var terms: AnyView? = nil
  public var footer: AnyView? = nil
  public var fallback: AnyView? = nil

  public init() {}
}

/// A price's amount in its currency: the plan's locale, else the device's (`formatPlanAmount` of `SubscriptionPlans.kt`).
public func formatPlanAmount(_ amount: Double, currency: String, locale: String? = nil) -> String {
  let formatter = NumberFormatter()
  formatter.numberStyle = .currency
  formatter.locale = (locale?.isEmpty ?? true) ? Locale.current : Locale(identifier: locale!)
  formatter.currencyCode = currency
  return formatter.string(from: NSNumber(value: amount)) ?? "\(amount) \(currency)"
}

/// `SubscriptionPlans($plan, { … })` (the kit's `SubscriptionPlans`, Android's `SubscriptionPlans.kt`, the DOM's
/// `subscription-plans.ts`): a product's plan-selection body; its host owns the scroll, the navigation and the billing. One column
/// 640 at most, 20 at the sides, 24 above and below, 28 between its parts:
///
/// - the hero, centred: the product's name and the chosen plan's label in the primary colour (display-4, semibold), its subtitle
///   (body) and its price, 10 apart. A price is the plan's worded `price` (title-2, secondary) or its `amount` in `currency` with
///   its `suffix` (title-2, 4 apart, one reading for VoiceOver) and its `priceDescription` 6 under it (body-2, secondary). Over
///   artwork the hero starts 96 down, the artwork `heroBackgroundHeight` (260) high behind the top of the body, faded into the
///   surface;
/// - the app's controls, then the plan selector: Bloom's `Segmented` (md) of the plans' labels, centred, scrolling sideways when
///   wide (none for a single plan, which offers no choice);
/// - the chosen plan's benefits 28 apart (the icon in a 40 column, 16 from its title, headline semibold, over its description,
///   body, secondary, 6 under it), then the plain neutral more-benefits button; with no plan chosen, `fallback`;
/// - the footer, 12 apart: the terms (caption-1, secondary, centred; a view keeps its own type), the solid accent purchase action
///   across the column (lg), disabled while no enabled plan is chosen, the action says so, or it is loading; then `footer`.
public struct SubscriptionPlans: View {
  @Binding var selection: String
  let options: SubscriptionPlansOptions

  public init(_ selection: Binding<String>, _ options: SubscriptionPlansOptions) {
    self._selection = selection
    self.options = options
  }

  /// The fade of the artwork into the surface: opaque at the top to clear at the bottom (the kit's mask).
  static let artworkFade = Gradient(stops: [
    .init(color: .black, location: 0),
    .init(color: .black.opacity(0.62), location: 0.28),
    .init(color: .black.opacity(0.14), location: 0.58),
    .init(color: .clear, location: 1),
  ])

  /// Whether the purchase action takes no press: no plan chosen, a disabled one, or the action disabled or loading.
  static func actionOff(chosen: SubscriptionPlan?, action: SubscriptionAction) -> Bool {
    chosen == nil || chosen?.disabled == true || action.disabled || action.loading
  }

  public var body: some View {
    let plans = options.plans.compactMap { SubscriptionPlan.from($0) }
    let chosen = plans.first { $0.id == selection }
    return SwiftUI.ZStack(alignment: .top) {
      if let art = options.heroBackground {
        art
          .frame(maxWidth: .infinity, maxHeight: .infinity)
          .frame(height: CGFloat(options.heroBackgroundHeight))
          .clipped()
          .mask { LinearGradient(gradient: Self.artworkFade, startPoint: .top, endPoint: .bottom) }
          .allowsHitTesting(false)
          .accessibilityHidden(true)
      }
      SwiftUI.VStack(alignment: .leading, spacing: 28) {
        hero(chosen)
        if let controls = options.controls { controls }
        // A selector of one plan offers no choice.
        if plans.count > 1 {
          let selector = Segmented($selection) {
            ForEach(Array(plans.enumerated()), id: \.offset) { _, plan in
              Option(plan.id, plan.label).bloomDisabled(plan.disabled)
            }
          }
          .size(.md)
          .bloomLabel(options.selectorLabel ?? "")
          ViewThatFits(in: .horizontal) {
            selector.frame(maxWidth: .infinity)
            SwiftUI.ScrollView(.horizontal, showsIndicators: false) { selector }
          }
        }
        if let chosen {
          benefits(chosen)
        } else if let fallback = options.fallback {
          fallback
        }
        if options.terms != nil || options.primaryAction != nil || options.footer != nil {
          footer(chosen)
        }
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .padding(.horizontal, 20)
      .padding(.vertical, 24)
    }
    .frame(maxWidth: 640)
  }

  private func hero(_ chosen: SubscriptionPlan?) -> some View {
    let branded = chosen?.heroTitle != nil
    return SwiftUI.VStack(alignment: .center, spacing: branded ? 20 : 10) {
      Group {
        if let chosen, let mark = chosen.heroTitle {
          mark
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("\(options.productName) \(chosen.label)")
        } else if let chosen {
          Text("\(options.productName) ", Text(chosen.label).bloomForeground(BloomColor(.primary)))
        } else {
          Text(options.productName)
        }
      }
      .bloomFont(.display4)
      .bloomWeight(.semibold)
      .multilineTextAlignment(.center)
      .accessibilityAddTraits(.isHeader)
      if let subtitle = chosen?.subtitle {
        Text(subtitle).bloomFont(.body).textAlign(.center)
      }
      if let chosen { SubscriptionPlanPrice(plan: chosen) }
    }
    .frame(maxWidth: .infinity)
    .padding(.top, options.heroBackground == nil ? 0 : (branded ? 56 : 96))
  }

  private func benefits(_ chosen: SubscriptionPlan) -> some View {
    SwiftUI.VStack(alignment: .leading, spacing: 28) {
      ForEach(Array(chosen.benefits.enumerated()), id: \.offset) { _, benefit in
        SwiftUI.HStack(alignment: .top, spacing: 16) {
          if let icon = benefit.icon {
            icon
              .frame(width: 40)
              .frame(minHeight: 40)
              .accessibilityHidden(true)
          }
          SwiftUI.VStack(alignment: .leading, spacing: 6) {
            Text(benefit.title)
              .bloomFont(.headline)
              .bloomWeight(.semibold)
              .accessibilityAddTraits(.isHeader)
            if let description = benefit.description {
              Text(description).bloomFont(.body).bloomForeground(BloomColor(.muted))
            }
          }
          .frame(maxWidth: .infinity, alignment: .leading)
        }
      }
      if let more = options.moreBenefits {
        Button(more.label)
          .style(.plain)
          .tint(.neutral)
          .loading(more.loading)
          .bloomDisabled(more.disabled)
          .bloomOnPress { more.onPress?() }
      }
    }
  }

  private func footer(_ chosen: SubscriptionPlan?) -> some View {
    SwiftUI.VStack(alignment: .center, spacing: 12) {
      if let terms = options.terms {
        terms
          .bloomFont(.caption1)
          .bloomForeground(BloomColor(.muted))
          .multilineTextAlignment(.center)
          .frame(maxWidth: .infinity)
      }
      if let action = options.primaryAction {
        let off = Self.actionOff(chosen: chosen, action: action)
        Button(action.label)
          .size(.lg)
          .style(.solid)
          .tint(.accent)
          .loading(action.loading)
          .bloomDisabled(off)
          .fullWidth()
          .bloomOnPress { if !off { action.onPress?() } }
      }
      if let footer = options.footer { footer }
    }
    .frame(maxWidth: .infinity)
  }
}

/// `SubscriptionPrice`: the amount and its period read as one, the description under it; or the worded price.
struct SubscriptionPlanPrice: View {
  let plan: SubscriptionPlan

  var body: some View {
    if let amount = plan.amount, let currency = plan.currency {
      let formatted = formatPlanAmount(amount, currency: currency, locale: plan.locale)
      SwiftUI.VStack(alignment: .center, spacing: 6) {
        let branded = plan.heroTitle != nil
        let layout = branded ? AnyLayout(VStackLayout(spacing: 2)) : AnyLayout(HStackLayout(spacing: 4))
        layout {
          Text(formatted).bloomFont(branded ? .display3 : .title2)
            .bloomWeight(branded ? .semibold : .regular)
            .monospacedDigit()
            .contentTransition(.numeric, amount)
            .bloomAnimation(.roll, amount)
          if let suffix = plan.suffix {
            if branded {
              Text(suffix).bloomFont(.body).bloomForeground(BloomColor(.muted)).textAlign(.center)
            } else {
              Text(suffix).bloomFont(.title2).monospacedDigit()
            }
          }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel([formatted, plan.suffix].compactMap { $0 }.joined(separator: " "))
        if let note = plan.priceDescription {
          Text(note).bloomFont(.body2).bloomForeground(BloomColor(.muted)).textAlign(.center)
        }
      }
      .frame(maxWidth: .infinity)
    } else if let price = plan.price {
      Text(price)
        .bloomFont(.title2)
        .bloomForeground(BloomColor(.muted))
        .textAlign(.center)
        .frame(maxWidth: .infinity)
    }
  }
}

// ---- Social brand data -----------------------------------------------------------------------

/// A provider: its name in the label, its fill for `colorful` (`nil`: the theme's accent), and its one-colour glyph.
struct SocialBrandProvider: Sendable {
  let label: String
  let brand: UInt32?
  let viewBox: String
  let path: String
}

/// A gradient stop: where (0 to 1) and its colour (`0xAARRGGBB`).
struct SocialBrandStop: Sendable {
  let at: Double
  let argb: UInt32
}

/// A gradient a colour mark's shape names, in fractions of the shape's bounding box.
struct SocialBrandGradient: Sendable {
  let id: String
  let x1: Double
  let y1: Double
  let x2: Double
  let y2: Double
  let stops: [SocialBrandStop]
}

/// A shape of a colour mark: a path (`d`), or a circle (`circle` = cx, cy, r); `fill` a colour or `gradient` a gradient's id.
struct SocialBrandShape: Sendable {
  var d: String? = nil
  var circle: [Double]? = nil
  var fill: UInt32 = 0
  var gradient: String? = nil
}

/// A provider's full-colour mark.
struct SocialBrandLogo: Sendable {
  let viewBox: String
  let nodes: [SocialBrandShape]
  var gradients: [SocialBrandGradient] = []
}

/// The marks `SocialButton` draws: `SocialBrands.kt` (the DOM's `social-brands.ts`) as Swift data. The single-colour glyphs are
/// Simple Icons' (CC0 1.0, 24-unit) and, for LinkedIn, Slack, Microsoft and Amazon, Bootstrap Icons' (MIT, 16-unit), each with
/// its own viewBox; the full-colour marks of the outlined (`white`) style are SVG Logos' (CC0 1.0), Amazon has none. Oxy's mark is
/// Oxy's own drawing: the outer silhouette over `oxyViewBox`, the inner ring and the letters moved by (465, 188) and clipped to
/// 1427 × 1151. The logos are trademarks of their owners.
enum SocialBrandData {
  static let providers: [String: SocialBrandProvider] = [
    "oxy": SocialBrandProvider(label: "Oxy", brand: nil, viewBox: "80.58 263.58 1009.84 1002.84", path: "M520.4336 284.25c-48.73438 5.57422-93.89844 40.73047-120.91016 93.60938-13.57422 26.72656-22.57813 60.8828-24.4375 92.32421l-.85547 15.29297-12.29297-6.28906c-34.8711-17.72266-66.16797-25.4414-103.75781-25.58203-33.15625-.14453-56.59375 4.85937-81.3164 17.14844-37.73048 18.86718-61.59767 48.16406-72.46095 88.60937-4 15.0039-4.42968 47.30469-.85546 63.59766 8.28906 36.8711 26.72656 70.74218 54.30859 99.46875 13.71875 14.14843 36.01562 32.30078 48.01953 39.01562 3.14453 1.85938 5.85938 3.71485 5.85938 4.14453 0 .4297-2.57422 2.28907-5.71875 4.14454-12.28907 7.0039-34.29688 25.01171-47.875 39.16015-59.88282 62.16797-74.60157 144.77344-36.30079 203.51172 21.4375 32.8711 55.3086 54.3086 99.1836 62.88281 17.57812 3.42969 53.44922 3.42969 72.74219 0 23.72656-4.28906 45.44921-11.57422 67.88671-22.86719l13.00391-6.57421v8.28906c0 19.15234 4.85938 46.44922 12.29297 68.88672 29.72656 90.03515 106.32812 140.6289 182.64453 120.76172 35.44531-9.28907 69.3164-35.15625 92.32422-70.7422 19.72266-30.58202 33.01562-72.60155 35.30078-111.7578l.85938-15.15235 12.71875 6.4336c36.01562 18.0078 66.74218 25.4375 105.47265 25.29687 36.15625-.14453 62.59766-6.86328 90.75-23.29687 14.71875-8.57422 36.30078-29.8711 44.875-44.16016 14.00781-23.29688 19.00781-41.875 19.15234-70.3164.14063-29.15235-3.85937-46.16016-17.57812-75.31641-16.57813-35.01563-49.02344-71.17188-83.17969-92.32422-5.28515-3.28516-9.71875-6.28906-9.71875-6.71484 0-.4297 4.4336-3.4297 9.71875-6.71875 24.15235-15.00391 52.45313-42.44532 68.17188-66.16797 25.4375-38.16016 36.8711-79.32032 32.30078-116.6211-7.71875-62.16797-52.02344-106.75781-119.48047-120.05078-19.00781-3.85547-54.8789-3.57031-75.7461.57422-21.72265 4.28516-39.73046 10.28906-60.30859 20.29297l-17.57812 8.4336v-8.14844c0-40.30079-16.57813-91.89454-40.16016-125.33594-27.72656-39.01563-64.88281-62.45313-107.61719-67.88672-12.71875-1.57031-14.14843-1.57031-29.4375.14453zm0 0"),
    "google": SocialBrandProvider(label: "Google", brand: nil, viewBox: "0 0 24 24", path: "M12.48 10.92v3.28h7.84c-.24 1.84-.853 3.187-1.787 4.133-1.147 1.147-2.933 2.4-6.053 2.4-4.827 0-8.6-3.893-8.6-8.72s3.773-8.72 8.6-8.72c2.6 0 4.507 1.027 5.907 2.347l2.307-2.307C18.747 1.44 16.133 0 12.48 0 5.867 0 .307 5.387.307 12s5.56 12 12.173 12c3.573 0 6.267-1.173 8.373-3.36 2.16-2.16 2.84-5.213 2.84-7.667 0-.76-.053-1.467-.173-2.053H12.48z"),
    "apple": SocialBrandProvider(label: "Apple", brand: 0xFF000000, viewBox: "0 0 24 24", path: "M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"),
    "github": SocialBrandProvider(label: "GitHub", brand: 0xFF181717, viewBox: "0 0 24 24", path: "M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12"),
    "gitlab": SocialBrandProvider(label: "GitLab", brand: 0xFFFC6D26, viewBox: "0 0 24 24", path: "m23.6004 9.5927-.0337-.0862L20.3.9814a.851.851 0 0 0-.3362-.405.8748.8748 0 0 0-.9997.0539.8748.8748 0 0 0-.29.4399l-2.2055 6.748H7.5375l-2.2057-6.748a.8573.8573 0 0 0-.29-.4412.8748.8748 0 0 0-.9997-.0537.8585.8585 0 0 0-.3362.4049L.4332 9.5015l-.0325.0862a6.0657 6.0657 0 0 0 2.0119 7.0105l.0113.0087.03.0213 4.976 3.7264 2.462 1.8633 1.4995 1.1321a1.0085 1.0085 0 0 0 1.2197 0l1.4995-1.1321 2.4619-1.8633 5.006-3.7489.0125-.01a6.0682 6.0682 0 0 0 2.0094-7.003z"),
    "microsoft": SocialBrandProvider(label: "Microsoft", brand: 0xFF5E5E5E, viewBox: "0 0 16 16", path: "M7.462 0H0v7.19h7.462zM16 0H8.538v7.19H16zM7.462 8.211H0V16h7.462zm8.538 0H8.538V16H16z"),
    "x": SocialBrandProvider(label: "X", brand: 0xFF000000, viewBox: "0 0 24 24", path: "M14.234 10.162 22.977 0h-2.072l-7.591 8.824L7.251 0H.258l9.168 13.343L.258 24H2.33l8.016-9.318L16.749 24h6.993zm-2.837 3.299-.929-1.329L3.076 1.56h3.182l5.965 8.532.929 1.329 7.754 11.09h-3.182z"),
    "facebook": SocialBrandProvider(label: "Facebook", brand: 0xFF0866FF, viewBox: "0 0 24 24", path: "M9.101 23.691v-7.98H6.627v-3.667h2.474v-1.58c0-4.085 1.848-5.978 5.858-5.978.401 0 .955.042 1.468.103a8.68 8.68 0 0 1 1.141.195v3.325a8.623 8.623 0 0 0-.653-.036 26.805 26.805 0 0 0-.733-.009c-.707 0-1.259.096-1.675.309a1.686 1.686 0 0 0-.679.622c-.258.42-.374.995-.374 1.752v1.297h3.919l-.386 2.103-.287 1.564h-3.246v8.245C19.396 23.238 24 18.179 24 12.044c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.628 3.874 10.35 9.101 11.647Z"),
    "linkedin": SocialBrandProvider(label: "LinkedIn", brand: 0xFF0A66C2, viewBox: "0 0 16 16", path: "M0 1.146C0 .513.526 0 1.175 0h13.65C15.474 0 16 .513 16 1.146v13.708c0 .633-.526 1.146-1.175 1.146H1.175C.526 16 0 15.487 0 14.854zm4.943 12.248V6.169H2.542v7.225zm-1.2-8.212c.837 0 1.358-.554 1.358-1.248-.015-.709-.52-1.248-1.342-1.248S2.4 3.226 2.4 3.934c0 .694.521 1.248 1.327 1.248zm4.908 8.212V9.359c0-.216.016-.432.08-.586.173-.431.568-.878 1.232-.878.869 0 1.216.662 1.216 1.634v3.865h2.401V9.25c0-2.22-1.184-3.252-2.764-3.252-1.274 0-1.845.7-2.165 1.193v.025h-.016l.016-.025V6.169h-2.4c.03.678 0 7.225 0 7.225z"),
    "discord": SocialBrandProvider(label: "Discord", brand: 0xFF5865F2, viewBox: "0 0 24 24", path: "M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z"),
    "slack": SocialBrandProvider(label: "Slack", brand: 0xFF4A154B, viewBox: "0 0 16 16", path: "M3.362 10.11c0 .926-.756 1.681-1.681 1.681S0 11.036 0 10.111.756 8.43 1.68 8.43h1.682zm.846 0c0-.924.756-1.68 1.681-1.68s1.681.756 1.681 1.68v4.21c0 .924-.756 1.68-1.68 1.68a1.685 1.685 0 0 1-1.682-1.68zM5.89 3.362c-.926 0-1.682-.756-1.682-1.681S4.964 0 5.89 0s1.68.756 1.68 1.68v1.682zm0 .846c.924 0 1.68.756 1.68 1.681S6.814 7.57 5.89 7.57H1.68C.757 7.57 0 6.814 0 5.89c0-.926.756-1.682 1.68-1.682zm6.749 1.682c0-.926.755-1.682 1.68-1.682S16 4.964 16 5.889s-.756 1.681-1.68 1.681h-1.681zm-.848 0c0 .924-.755 1.68-1.68 1.68A1.685 1.685 0 0 1 8.43 5.89V1.68C8.43.757 9.186 0 10.11 0c.926 0 1.681.756 1.681 1.68zm-1.681 6.748c.926 0 1.682.756 1.682 1.681S11.036 16 10.11 16s-1.681-.756-1.681-1.68v-1.682h1.68zm0-.847c-.924 0-1.68-.755-1.68-1.68s.756-1.681 1.68-1.681h4.21c.924 0 1.68.756 1.68 1.68 0 .926-.756 1.681-1.68 1.681z"),
    "figma": SocialBrandProvider(label: "Figma", brand: 0xFFF24E1E, viewBox: "0 0 24 24", path: "M15.852 8.981h-4.588V0h4.588c2.476 0 4.49 2.014 4.49 4.49s-2.014 4.491-4.49 4.491zM12.735 7.51h3.117c1.665 0 3.019-1.355 3.019-3.019s-1.355-3.019-3.019-3.019h-3.117V7.51zm0 1.471H8.148c-2.476 0-4.49-2.014-4.49-4.49S5.672 0 8.148 0h4.588v8.981zm-4.587-7.51c-1.665 0-3.019 1.355-3.019 3.019s1.354 3.02 3.019 3.02h3.117V1.471H8.148zm4.587 15.019H8.148c-2.476 0-4.49-2.014-4.49-4.49s2.014-4.49 4.49-4.49h4.588v8.98zM8.148 8.981c-1.665 0-3.019 1.355-3.019 3.019s1.355 3.019 3.019 3.019h3.117V8.981H8.148zM8.172 24c-2.489 0-4.515-2.014-4.515-4.49s2.014-4.49 4.49-4.49h4.588v4.441c0 2.503-2.047 4.539-4.563 4.539zm-.024-7.51a3.023 3.023 0 0 0-3.019 3.019c0 1.665 1.365 3.019 3.044 3.019 1.705 0 3.093-1.376 3.093-3.068v-2.97H8.148zm7.704 0h-.098c-2.476 0-4.49-2.014-4.49-4.49s2.014-4.49 4.49-4.49h.098c2.476 0 4.49 2.014 4.49 4.49s-2.014 4.49-4.49 4.49zm-.097-7.509c-1.665 0-3.019 1.355-3.019 3.019s1.355 3.019 3.019 3.019h.098c1.665 0 3.019-1.355 3.019-3.019s-1.355-3.019-3.019-3.019h-.098z"),
    "notion": SocialBrandProvider(label: "Notion", brand: 0xFF000000, viewBox: "0 0 24 24", path: "M4.459 4.208c.746.606 1.026.56 2.428.466l13.215-.793c.28 0 .047-.28-.046-.326L17.86 1.968c-.42-.326-.981-.7-2.055-.607L3.01 2.295c-.466.046-.56.28-.374.466zm.793 3.08v13.904c0 .747.373 1.027 1.214.98l14.523-.84c.841-.046.935-.56.935-1.167V6.354c0-.606-.233-.933-.748-.887l-15.177.887c-.56.047-.747.327-.747.933zm14.337.745c.093.42 0 .84-.42.888l-.7.14v10.264c-.608.327-1.168.514-1.635.514-.748 0-.935-.234-1.495-.933l-4.577-7.186v6.952L12.21 19s0 .84-1.168.84l-3.222.186c-.093-.186 0-.653.327-.746l.84-.233V9.854L7.822 9.76c-.094-.42.14-1.026.793-1.073l3.456-.233 4.764 7.279v-6.44l-1.215-.139c-.093-.514.28-.887.747-.933zM1.936 1.035l13.31-.98c1.634-.14 2.055-.047 3.082.7l4.249 2.986c.7.513.934.653.934 1.213v16.378c0 1.026-.373 1.634-1.68 1.726l-15.458.934c-.98.047-1.448-.093-1.962-.747l-3.129-4.06c-.56-.747-.793-1.306-.793-1.96V2.667c0-.839.374-1.54 1.447-1.632z"),
    "dropbox": SocialBrandProvider(label: "Dropbox", brand: 0xFF0061FF, viewBox: "0 0 24 24", path: "M6 1.807L0 5.629l6 3.822 6.001-3.822L6 1.807zM18 1.807l-6 3.822 6 3.822 6-3.822-6-3.822zM0 13.274l6 3.822 6.001-3.822L6 9.452l-6 3.822zM18 9.452l-6 3.822 6 3.822 6-3.822-6-3.822zM6 18.371l6.001 3.822 6-3.822-6-3.822L6 18.371z"),
    "spotify": SocialBrandProvider(label: "Spotify", brand: 0xFF1ED760, viewBox: "0 0 24 24", path: "M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z"),
    "twitch": SocialBrandProvider(label: "Twitch", brand: 0xFF9146FF, viewBox: "0 0 24 24", path: "M11.571 4.714h1.715v5.143H11.57zm4.715 0H18v5.143h-1.714zM6 0L1.714 4.286v15.428h5.143V24l4.286-4.286h3.428L22.286 12V0zm14.571 11.143l-3.428 3.428h-3.429l-3 3v-3H6.857V1.714h13.714Z"),
    "reddit": SocialBrandProvider(label: "Reddit", brand: 0xFFFF4500, viewBox: "0 0 24 24", path: "M12 0C5.373 0 0 5.373 0 12c0 3.314 1.343 6.314 3.515 8.485l-2.286 2.286C.775 23.225 1.097 24 1.738 24H12c6.627 0 12-5.373 12-12S18.627 0 12 0Zm4.388 3.199c1.104 0 1.999.895 1.999 1.999 0 1.105-.895 2-1.999 2-.946 0-1.739-.657-1.947-1.539v.002c-1.147.162-2.032 1.15-2.032 2.341v.007c1.776.067 3.4.567 4.686 1.363.473-.363 1.064-.58 1.707-.58 1.547 0 2.802 1.254 2.802 2.802 0 1.117-.655 2.081-1.601 2.531-.088 3.256-3.637 5.876-7.997 5.876-4.361 0-7.905-2.617-7.998-5.87-.954-.447-1.614-1.415-1.614-2.538 0-1.548 1.255-2.802 2.803-2.802.645 0 1.239.218 1.712.585 1.275-.79 2.881-1.291 4.64-1.365v-.01c0-1.663 1.263-3.034 2.88-3.207.188-.911.993-1.595 1.959-1.595Zm-8.085 8.376c-.784 0-1.459.78-1.506 1.797-.047 1.016.64 1.429 1.426 1.429.786 0 1.371-.369 1.418-1.385.047-1.017-.553-1.841-1.338-1.841Zm7.406 0c-.786 0-1.385.824-1.338 1.841.047 1.017.634 1.385 1.418 1.385.785 0 1.473-.413 1.426-1.429-.046-1.017-.721-1.797-1.506-1.797Zm-3.703 4.013c-.974 0-1.907.048-2.77.135-.147.015-.241.168-.183.305.483 1.154 1.622 1.964 2.953 1.964 1.33 0 2.47-.81 2.953-1.964.057-.137-.037-.29-.184-.305-.863-.087-1.795-.135-2.769-.135Z"),
    "tiktok": SocialBrandProvider(label: "TikTok", brand: 0xFF000000, viewBox: "0 0 24 24", path: "M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"),
    "instagram": SocialBrandProvider(label: "Instagram", brand: 0xFFFF0069, viewBox: "0 0 24 24", path: "M7.0301.084c-1.2768.0602-2.1487.264-2.911.5634-.7888.3075-1.4575.72-2.1228 1.3877-.6652.6677-1.075 1.3368-1.3802 2.127-.2954.7638-.4956 1.6365-.552 2.914-.0564 1.2775-.0689 1.6882-.0626 4.947.0062 3.2586.0206 3.6671.0825 4.9473.061 1.2765.264 2.1482.5635 2.9107.308.7889.72 1.4573 1.388 2.1228.6679.6655 1.3365 1.0743 2.1285 1.38.7632.295 1.6361.4961 2.9134.552 1.2773.056 1.6884.069 4.9462.0627 3.2578-.0062 3.668-.0207 4.9478-.0814 1.28-.0607 2.147-.2652 2.9098-.5633.7889-.3086 1.4578-.72 2.1228-1.3881.665-.6682 1.0745-1.3378 1.3795-2.1284.2957-.7632.4966-1.636.552-2.9124.056-1.2809.0692-1.6898.063-4.948-.0063-3.2583-.021-3.6668-.0817-4.9465-.0607-1.2797-.264-2.1487-.5633-2.9117-.3084-.7889-.72-1.4568-1.3876-2.1228C21.2982 1.33 20.628.9208 19.8378.6165 19.074.321 18.2017.1197 16.9244.0645 15.6471.0093 15.236-.005 11.977.0014 8.718.0076 8.31.0215 7.0301.0839m.1402 21.6932c-1.17-.0509-1.8053-.2453-2.2287-.408-.5606-.216-.96-.4771-1.3819-.895-.422-.4178-.6811-.8186-.9-1.378-.1644-.4234-.3624-1.058-.4171-2.228-.0595-1.2645-.072-1.6442-.079-4.848-.007-3.2037.0053-3.583.0607-4.848.05-1.169.2456-1.805.408-2.2282.216-.5613.4762-.96.895-1.3816.4188-.4217.8184-.6814 1.3783-.9003.423-.1651 1.0575-.3614 2.227-.4171 1.2655-.06 1.6447-.072 4.848-.079 3.2033-.007 3.5835.005 4.8495.0608 1.169.0508 1.8053.2445 2.228.408.5608.216.96.4754 1.3816.895.4217.4194.6816.8176.9005 1.3787.1653.4217.3617 1.056.4169 2.2263.0602 1.2655.0739 1.645.0796 4.848.0058 3.203-.0055 3.5834-.061 4.848-.051 1.17-.245 1.8055-.408 2.2294-.216.5604-.4763.96-.8954 1.3814-.419.4215-.8181.6811-1.3783.9-.4224.1649-1.0577.3617-2.2262.4174-1.2656.0595-1.6448.072-4.8493.079-3.2045.007-3.5825-.006-4.848-.0608M16.953 5.5864A1.44 1.44 0 1 0 18.39 4.144a1.44 1.44 0 0 0-1.437 1.4424M5.8385 12.012c.0067 3.4032 2.7706 6.1557 6.173 6.1493 3.4026-.0065 6.157-2.7701 6.1506-6.1733-.0065-3.4032-2.771-6.1565-6.174-6.1498-3.403.0067-6.156 2.771-6.1496 6.1738M8 12.0077a4 4 0 1 1 4.008 3.9921A3.9996 3.9996 0 0 1 8 12.0077"),
    "telegram": SocialBrandProvider(label: "Telegram", brand: 0xFF26A5E4, viewBox: "0 0 24 24", path: "M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"),
    "whatsapp": SocialBrandProvider(label: "WhatsApp", brand: 0xFF25D366, viewBox: "0 0 24 24", path: "M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"),
    "amazon": SocialBrandProvider(label: "Amazon", brand: 0xFFFF9900, viewBox: "0 0 16 16", path: "M10.813 11.968c.157.083.36.074.5-.05l.005.005a90 90 0 0 1 1.623-1.405c.173-.143.143-.372.006-.563l-.125-.17c-.345-.465-.673-.906-.673-1.791v-3.3l.001-.335c.008-1.265.014-2.421-.933-3.305C10.404.274 9.06 0 8.03 0 6.017 0 3.77.75 3.296 3.24c-.047.264.143.404.316.443l2.054.22c.19-.009.33-.196.366-.387.176-.857.896-1.271 1.703-1.271.435 0 .929.16 1.188.55.264.39.26.91.257 1.376v.432q-.3.033-.621.065c-1.113.114-2.397.246-3.36.67C3.873 5.91 2.94 7.08 2.94 8.798c0 2.2 1.387 3.298 3.168 3.298 1.506 0 2.328-.354 3.489-1.54l.167.246c.274.405.456.675 1.047 1.166ZM6.03 8.431C6.03 6.627 7.647 6.3 9.177 6.3v.57c.001.776.002 1.434-.396 2.133-.336.595-.87.961-1.465.961-.812 0-1.286-.619-1.286-1.533M.435 12.174c2.629 1.603 6.698 4.084 13.183.997.28-.116.475.078.199.431C13.538 13.96 11.312 16 7.57 16 3.832 16 .968 13.446.094 12.386c-.24-.275.036-.4.199-.299z M13.828 11.943c.567-.07 1.468-.027 1.645.204.135.176-.004.966-.233 1.533-.23.563-.572.961-.762 1.115s-.333.094-.23-.137c.105-.23.684-1.663.455-1.963-.213-.278-1.177-.177-1.625-.13l-.09.009q-.142.013-.233.024c-.193.021-.245.027-.274-.032-.074-.209.779-.556 1.347-.623"),
    "bitbucket": SocialBrandProvider(label: "Bitbucket", brand: 0xFF0052CC, viewBox: "0 0 24 24", path: "M.778 1.213a.768.768 0 00-.768.892l3.263 19.81c.084.5.515.868 1.022.873H19.95a.772.772 0 00.77-.646l3.27-20.03a.768.768 0 00-.768-.891zM14.52 15.53H9.522L8.17 8.466h7.561z"),
    "auth0": SocialBrandProvider(label: "Auth0", brand: 0xFFEB5424, viewBox: "0 0 24 24", path: "M21.98 7.448L19.62 0H4.347L2.02 7.448c-1.352 4.312.03 9.206 3.815 12.015L12.007 24l6.157-4.552c3.755-2.81 5.182-7.688 3.815-12.015l-6.16 4.58 2.343 7.45-6.157-4.597-6.158 4.58 2.358-7.433-6.188-4.55 7.63-.045L12.008 0l2.356 7.404 7.615.044z"),
    "okta": SocialBrandProvider(label: "Okta", brand: 0xFF007DC1, viewBox: "0 0 24 24", path: "M12 0C5.389 0 0 5.35 0 12s5.35 12 12 12 12-5.35 12-12S18.611 0 12 0zm0 18c-3.325 0-6-2.675-6-6s2.675-6 6-6 6 2.675 6 6-2.675 6-6 6z"),
  ]

  static let colorLogos: [String: SocialBrandLogo] = [
    "google": SocialBrandLogo(
      viewBox: "0 0 256 262",
      nodes: [
        SocialBrandShape(d: "M255.878 133.451c0-10.734-.871-18.567-2.756-26.69H130.55v48.448h71.947c-1.45 12.04-9.283 30.172-26.69 42.356l-.244 1.622l38.755 30.023l2.685.268c24.659-22.774 38.875-56.282 38.875-96.027", fill: 0xFF4285F4),
        SocialBrandShape(d: "M130.55 261.1c35.248 0 64.839-11.605 86.453-31.622l-41.196-31.913c-11.024 7.688-25.82 13.055-45.257 13.055c-34.523 0-63.824-22.773-74.269-54.25l-1.531.13l-40.298 31.187l-.527 1.465C35.393 231.798 79.49 261.1 130.55 261.1", fill: 0xFF34A853),
        SocialBrandShape(d: "M56.281 156.37c-2.756-8.123-4.351-16.827-4.351-25.82c0-8.994 1.595-17.697 4.206-25.82l-.073-1.73L15.26 71.312l-1.335.635C5.077 89.644 0 109.517 0 130.55s5.077 40.905 13.925 58.602z", fill: 0xFFFBBC05),
        SocialBrandShape(d: "M130.55 50.479c24.514 0 41.05 10.589 50.479 19.438l36.844-35.974C195.245 12.91 165.798 0 130.55 0C79.49 0 35.393 29.301 13.925 71.947l42.211 32.783c10.59-31.477 39.891-54.251 74.414-54.251", fill: 0xFFEB4335),
      ]
    ),
    "apple": SocialBrandLogo(
      viewBox: "0 0 256 315",
      nodes: [
        SocialBrandShape(d: "M213.803 167.03c.442 47.58 41.74 63.413 42.197 63.615c-.35 1.116-6.599 22.563-21.757 44.716c-13.104 19.153-26.705 38.235-48.13 38.63c-21.05.388-27.82-12.483-51.888-12.483c-24.061 0-31.582 12.088-51.51 12.871c-20.68.783-36.428-20.71-49.64-39.793c-27-39.033-47.633-110.3-19.928-158.406c13.763-23.89 38.36-39.017 65.056-39.405c20.307-.387 39.475 13.662 51.889 13.662c12.406 0 35.699-16.895 60.186-14.414c10.25.427 39.026 4.14 57.503 31.186c-1.49.923-34.335 20.044-33.978 59.822M174.24 50.199c10.98-13.29 18.369-31.79 16.353-50.199c-15.826.636-34.962 10.546-46.314 23.828c-10.173 11.763-19.082 30.589-16.678 48.633c17.64 1.365 35.66-8.964 46.64-22.262", fill: 0xFF000000),
      ]
    ),
    "github": SocialBrandLogo(
      viewBox: "0 0 256 250",
      nodes: [
        SocialBrandShape(d: "M128.001 0C57.317 0 0 57.307 0 128.001c0 56.554 36.676 104.535 87.535 121.46c6.397 1.185 8.746-2.777 8.746-6.158c0-3.052-.12-13.135-.174-23.83c-35.61 7.742-43.124-15.103-43.124-15.103c-5.823-14.795-14.213-18.73-14.213-18.73c-11.613-7.944.876-7.78.876-7.78c12.853.902 19.621 13.19 19.621 13.19c11.417 19.568 29.945 13.911 37.249 10.64c1.149-8.272 4.466-13.92 8.127-17.116c-28.431-3.236-58.318-14.212-58.318-63.258c0-13.975 5-25.394 13.188-34.358c-1.329-3.224-5.71-16.242 1.24-33.874c0 0 10.749-3.44 35.21 13.121c10.21-2.836 21.16-4.258 32.038-4.307c10.878.049 21.837 1.47 32.066 4.307c24.431-16.56 35.165-13.12 35.165-13.12c6.967 17.63 2.584 30.65 1.255 33.873c8.207 8.964 13.173 20.383 13.173 34.358c0 49.163-29.944 59.988-58.447 63.157c4.591 3.972 8.682 11.762 8.682 23.704c0 17.126-.148 30.91-.148 35.126c0 3.407 2.304 7.398 8.792 6.14C219.37 232.5 256 184.537 256 128.002C256 57.307 198.691 0 128.001 0m-80.06 182.34c-.282.636-1.283.827-2.194.39c-.929-.417-1.45-1.284-1.15-1.922c.276-.655 1.279-.838 2.205-.399c.93.418 1.46 1.293 1.139 1.931m6.296 5.618c-.61.566-1.804.303-2.614-.591c-.837-.892-.994-2.086-.375-2.66c.63-.566 1.787-.301 2.626.591c.838.903 1 2.088.363 2.66m4.32 7.188c-.785.545-2.067.034-2.86-1.104c-.784-1.138-.784-2.503.017-3.05c.795-.547 2.058-.055 2.861 1.075c.782 1.157.782 2.522-.019 3.08m7.304 8.325c-.701.774-2.196.566-3.29-.49c-1.119-1.032-1.43-2.496-.726-3.27c.71-.776 2.213-.558 3.315.49c1.11 1.03 1.45 2.505.701 3.27m9.442 2.81c-.31 1.003-1.75 1.459-3.199 1.033c-1.448-.439-2.395-1.613-2.103-2.626c.301-1.01 1.747-1.484 3.207-1.028c1.446.436 2.396 1.602 2.095 2.622m10.744 1.193c.036 1.055-1.193 1.93-2.715 1.95c-1.53.034-2.769-.82-2.786-1.86c0-1.065 1.202-1.932 2.733-1.958c1.522-.03 2.768.818 2.768 1.868m10.555-.405c.182 1.03-.875 2.088-2.387 2.37c-1.485.271-2.861-.365-3.05-1.386c-.184-1.056.893-2.114 2.376-2.387c1.514-.263 2.868.356 3.061 1.403", fill: 0xFF161614),
      ]
    ),
    "gitlab": SocialBrandLogo(
      viewBox: "0 0 256 247",
      nodes: [
        SocialBrandShape(d: "m251.845 97.642l-.328-.986l-34.85-90.903c-.657-1.808-1.972-3.287-3.616-4.274Q210.586 0 207.627 0c-1.973 0-3.78.822-5.26 1.973a8.73 8.73 0 0 0-3.124 4.767l-23.506 71.999H80.56l-23.506-72c-.493-1.808-1.644-3.451-3.123-4.766C52.45.822 50.643 0 48.67 0s-3.781.329-5.425 1.48c-1.644.986-2.96 2.465-3.617 4.273L4.781 96.656l-.33.986c-10.355 26.959-1.479 57.37 21.535 74.794h.328c0 .164 53.096 39.944 53.096 39.944l26.3 19.89l15.946 12c3.78 2.96 9.205 2.96 12.986 0l15.945-12l26.3-19.89l53.424-39.944c23.014-17.425 31.726-47.835 21.37-74.794z", fill: 0xFFE24329),
        SocialBrandShape(d: "m251.845 97.642l-.328-.986c-17.26 3.616-33.205 10.85-46.849 21.04c-.164 0-41.424 31.398-76.602 57.863a18377 18377 0 0 0 48.657 36.821l53.424-39.944c23.013-17.425 31.726-47.835 21.37-74.794z", fill: 0xFFFC6D26),
        SocialBrandShape(d: "m79.245 212.38l26.301 19.89l15.945 12c3.78 2.96 9.206 2.96 12.986 0l15.945-12l26.301-19.89s-22.684-17.095-48.657-36.82c-26.136 19.725-48.82 36.82-48.82 36.82", fill: 0xFFFCA326),
        SocialBrandShape(d: "M51.465 117.697c-13.644-10.192-29.589-17.589-46.849-21.04l-.329.985c-10.356 26.959-1.479 57.37 21.534 74.794h.33c0 .164 53.094 39.944 53.094 39.944s22.685-17.095 48.821-36.82c-35.013-26.466-76.272-57.699-76.601-57.863", fill: 0xFFFC6D26),
      ]
    ),
    "microsoft": SocialBrandLogo(
      viewBox: "0 0 256 256",
      nodes: [
        SocialBrandShape(d: "M121.666 121.666H0V0h121.666z", fill: 0xFFF1511B),
        SocialBrandShape(d: "M256 121.666H134.335V0H256z", fill: 0xFF80CC28),
        SocialBrandShape(d: "M121.663 256.002H0V134.336h121.663z", fill: 0xFF00ADEF),
        SocialBrandShape(d: "M256 256.002H134.335V134.336H256z", fill: 0xFFFBBC09),
      ]
    ),
    "x": SocialBrandLogo(
      viewBox: "0 0 251 256",
      nodes: [
        SocialBrandShape(d: "M149.079 108.399L242.33 0h-22.098l-80.97 94.12L74.59 0H0l97.796 142.328L0 256h22.1l85.507-99.395L175.905 256h74.59L149.073 108.399zM118.81 143.58l-9.909-14.172l-78.84-112.773h33.943l63.625 91.011l9.909 14.173l82.705 118.3H186.3l-67.49-96.533z", fill: 0xFF000000),
      ]
    ),
    "facebook": SocialBrandLogo(
      viewBox: "0 0 256 256",
      nodes: [
        SocialBrandShape(d: "M256 128C256 57.308 198.692 0 128 0S0 57.308 0 128c0 63.888 46.808 116.843 108 126.445V165H75.5v-37H108V99.8c0-32.08 19.11-49.8 48.348-49.8C170.352 50 185 52.5 185 52.5V84h-16.14C152.959 84 148 93.867 148 103.99V128h35.5l-5.675 37H148v89.445c61.192-9.602 108-62.556 108-126.445", fill: 0xFF1877F2),
        SocialBrandShape(d: "m177.825 165l5.675-37H148v-24.01C148 93.866 152.959 84 168.86 84H185V52.5S170.352 50 156.347 50C127.11 50 108 67.72 108 99.8V128H75.5v37H108v89.445A129 129 0 0 0 128 256a129 129 0 0 0 20-1.555V165z", fill: 0xFFFFFFFF),
      ]
    ),
    "linkedin": SocialBrandLogo(
      viewBox: "0 0 256 256",
      nodes: [
        SocialBrandShape(d: "M218.123 218.127h-37.931v-59.403c0-14.165-.253-32.4-19.728-32.4c-19.756 0-22.779 15.434-22.779 31.369v60.43h-37.93V95.967h36.413v16.694h.51a39.91 39.91 0 0 1 35.928-19.733c38.445 0 45.533 25.288 45.533 58.186zM56.955 79.27c-12.157.002-22.014-9.852-22.016-22.009s9.851-22.014 22.008-22.016c12.157-.003 22.014 9.851 22.016 22.008A22.013 22.013 0 0 1 56.955 79.27m18.966 138.858H37.95V95.967h37.97zM237.033.018H18.89C8.58-.098.125 8.161-.001 18.471v219.053c.122 10.315 8.576 18.582 18.89 18.474h218.144c10.336.128 18.823-8.139 18.966-18.474V18.454c-.147-10.33-8.635-18.588-18.966-18.453", fill: 0xFF0A66C2),
      ]
    ),
    "discord": SocialBrandLogo(
      viewBox: "0 0 256 199",
      nodes: [
        SocialBrandShape(d: "M216.856 16.597A208.5 208.5 0 0 0 164.042 0c-2.275 4.113-4.933 9.645-6.766 14.046q-29.538-4.442-58.533 0c-1.832-4.4-4.55-9.933-6.846-14.046a207.8 207.8 0 0 0-52.855 16.638C5.618 67.147-3.443 116.4 1.087 164.956c22.169 16.555 43.653 26.612 64.775 33.193A161 161 0 0 0 79.735 175.3a136.4 136.4 0 0 1-21.846-10.632a109 109 0 0 0 5.356-4.237c42.122 19.702 87.89 19.702 129.51 0a132 132 0 0 0 5.355 4.237a136 136 0 0 1-21.886 10.653c4.006 8.02 8.638 15.67 13.873 22.848c21.142-6.58 42.646-16.637 64.815-33.213c5.316-56.288-9.08-105.09-38.056-148.36M85.474 135.095c-12.645 0-23.015-11.805-23.015-26.18s10.149-26.2 23.015-26.2s23.236 11.804 23.015 26.2c.02 14.375-10.148 26.18-23.015 26.18m85.051 0c-12.645 0-23.014-11.805-23.014-26.18s10.148-26.2 23.014-26.2c12.867 0 23.236 11.804 23.015 26.2c0 14.375-10.148 26.18-23.015 26.18", fill: 0xFF5865F2),
      ]
    ),
    "slack": SocialBrandLogo(
      viewBox: "0 0 256 256",
      nodes: [
        SocialBrandShape(d: "M53.841 161.32c0 14.832-11.987 26.82-26.819 26.82S.203 176.152.203 161.32c0-14.831 11.987-26.818 26.82-26.818H53.84zm13.41 0c0-14.831 11.987-26.818 26.819-26.818s26.819 11.987 26.819 26.819v67.047c0 14.832-11.987 26.82-26.82 26.82c-14.83 0-26.818-11.988-26.818-26.82z", fill: 0xFFE01E5A),
        SocialBrandShape(d: "M94.07 53.638c-14.832 0-26.82-11.987-26.82-26.819S79.239 0 94.07 0s26.819 11.987 26.819 26.819v26.82zm0 13.613c14.832 0 26.819 11.987 26.819 26.819s-11.987 26.819-26.82 26.819H26.82C11.987 120.889 0 108.902 0 94.069c0-14.83 11.987-26.818 26.819-26.818z", fill: 0xFF36C5F0),
        SocialBrandShape(d: "M201.55 94.07c0-14.832 11.987-26.82 26.818-26.82s26.82 11.988 26.82 26.82s-11.988 26.819-26.82 26.819H201.55zm-13.41 0c0 14.832-11.988 26.819-26.82 26.819c-14.831 0-26.818-11.987-26.818-26.82V26.82C134.502 11.987 146.489 0 161.32 0s26.819 11.987 26.819 26.819z", fill: 0xFF2EB67D),
        SocialBrandShape(d: "M161.32 201.55c14.832 0 26.82 11.987 26.82 26.818s-11.988 26.82-26.82 26.82c-14.831 0-26.818-11.988-26.818-26.82V201.55zm0-13.41c-14.831 0-26.818-11.988-26.818-26.82c0-14.831 11.987-26.818 26.819-26.818h67.25c14.832 0 26.82 11.987 26.82 26.819s-11.988 26.819-26.82 26.819z", fill: 0xFFECB22E),
      ]
    ),
    "figma": SocialBrandLogo(
      viewBox: "0 0 256 384",
      nodes: [
        SocialBrandShape(d: "M64 384c35.328 0 64-28.672 64-64v-64H64c-35.328 0-64 28.672-64 64s28.672 64 64 64", fill: 0xFF0ACF83),
        SocialBrandShape(d: "M0 192c0-35.328 28.672-64 64-64h64v128H64c-35.328 0-64-28.672-64-64", fill: 0xFFA259FF),
        SocialBrandShape(d: "M0 64C0 28.672 28.672 0 64 0h64v128H64C28.672 128 0 99.328 0 64", fill: 0xFFF24E1E),
        SocialBrandShape(d: "M128 0h64c35.328 0 64 28.672 64 64s-28.672 64-64 64h-64z", fill: 0xFFFF7262),
        SocialBrandShape(d: "M256 192c0 35.328-28.672 64-64 64s-64-28.672-64-64s28.672-64 64-64s64 28.672 64 64", fill: 0xFF1ABCFE),
      ]
    ),
    "notion": SocialBrandLogo(
      viewBox: "0 0 256 268",
      nodes: [
        SocialBrandShape(d: "M16.092 11.538L164.09.608c18.179-1.56 22.85-.508 34.28 7.801l47.243 33.282C253.406 47.414 256 48.975 256 55.207v182.527c0 11.439-4.155 18.205-18.696 19.24L65.44 267.378c-10.913.517-16.11-1.043-21.825-8.327L8.826 213.814C2.586 205.487 0 199.254 0 191.97V29.726c0-9.352 4.155-17.153 16.092-18.188", fill: 0xFFFFFFFF),
        SocialBrandShape(d: "M164.09.608L16.092 11.538C4.155 12.573 0 20.374 0 29.726v162.245c0 7.284 2.585 13.516 8.826 21.843l34.789 45.237c5.715 7.284 10.912 8.844 21.825 8.327l171.864-10.404c14.532-1.035 18.696-7.801 18.696-19.24V55.207c0-5.911-2.336-7.614-9.21-12.66l-1.185-.856L198.37 8.409C186.94.1 182.27-.952 164.09.608M69.327 52.22c-14.033.945-17.216 1.159-25.186-5.323L23.876 30.778c-2.06-2.086-1.026-4.69 4.163-5.207l142.274-10.395c11.947-1.043 18.17 3.12 22.842 6.758l24.401 17.68c1.043.525 3.638 3.637.517 3.637L71.146 52.095zm-16.36 183.954V81.222c0-6.767 2.077-9.887 8.3-10.413L230.02 60.93c5.724-.517 8.31 3.12 8.31 9.879v153.917c0 6.767-1.044 12.49-10.387 13.008l-161.487 9.361c-9.343.517-13.489-2.594-13.489-10.921M212.377 89.53c1.034 4.681 0 9.362-4.681 9.897l-7.783 1.542v114.404c-6.758 3.637-12.981 5.715-18.18 5.715c-8.308 0-10.386-2.604-16.609-10.396l-50.898-80.079v77.476l16.1 3.646s0 9.362-12.989 9.362l-35.814 2.077c-1.043-2.086 0-7.284 3.63-8.318l9.351-2.595V109.823l-12.98-1.052c-1.044-4.68 1.55-11.439 8.826-11.965l38.426-2.585l52.958 81.113v-71.76l-13.498-1.552c-1.043-5.733 3.111-9.896 8.3-10.404z", fill: 0xFF000000),
      ]
    ),
    "dropbox": SocialBrandLogo(
      viewBox: "0 0 256 218",
      nodes: [
        SocialBrandShape(d: "M63.995 0L0 40.771l63.995 40.772L128 40.771zM192 0l-64 40.775l64 40.775l64.001-40.775zM0 122.321l63.995 40.772L128 122.321L63.995 81.55zM192 81.55l-64 40.775l64 40.774l64-40.774zM64 176.771l64.005 40.772L192 176.771L128.005 136z", fill: 0xFF0061FF),
      ]
    ),
    "spotify": SocialBrandLogo(
      viewBox: "0 0 256 256",
      nodes: [
        SocialBrandShape(d: "M128 0C57.308 0 0 57.309 0 128c0 70.696 57.309 128 128 128c70.697 0 128-57.304 128-128C256 57.314 198.697.007 127.998.007zm58.699 184.614c-2.293 3.76-7.215 4.952-10.975 2.644c-30.053-18.357-67.885-22.515-112.44-12.335a7.98 7.98 0 0 1-9.552-6.007a7.97 7.97 0 0 1 6-9.553c48.76-11.14 90.583-6.344 124.323 14.276c3.76 2.308 4.952 7.215 2.644 10.975m15.667-34.853c-2.89 4.695-9.034 6.178-13.726 3.289c-34.406-21.148-86.853-27.273-127.548-14.92c-5.278 1.594-10.852-1.38-12.454-6.649c-1.59-5.278 1.386-10.842 6.655-12.446c46.485-14.106 104.275-7.273 143.787 17.007c4.692 2.89 6.175 9.034 3.286 13.72zm1.345-36.293C162.457 88.964 94.394 86.71 55.007 98.666c-6.325 1.918-13.014-1.653-14.93-7.978c-1.917-6.328 1.65-13.012 7.98-14.935C93.27 62.027 168.434 64.68 215.929 92.876c5.702 3.376 7.566 10.724 4.188 16.405c-3.362 5.69-10.73 7.565-16.4 4.187z", fill: 0xFF1ED760),
      ]
    ),
    "twitch": SocialBrandLogo(
      viewBox: "0 0 256 268",
      nodes: [
        SocialBrandShape(d: "M17.458 0L0 46.556v186.201h63.983v34.934h34.931l34.898-34.934h52.36L256 162.954V0zm23.259 23.263H232.73v128.029l-40.739 40.741H128L93.113 226.92v-34.886H40.717zm64.008 116.405H128V69.844h-23.275zm63.997 0h23.27V69.844h-23.27z", fill: 0xFF5A3E85),
      ]
    ),
    "reddit": SocialBrandLogo(
      viewBox: "0 0 256 256",
      nodes: [
        SocialBrandShape(circle: [128.0, 128.0, 128.0], fill: 0xFFFF4500),
        SocialBrandShape(d: "M213.15 129.22c0-10.376-8.391-18.617-18.617-18.617a18.74 18.74 0 0 0-12.97 5.189c-12.818-9.157-30.368-15.107-49.9-15.87l8.544-39.981l27.773 5.95c.307 7.02 6.104 12.667 13.278 12.667c7.324 0 13.275-5.95 13.275-13.278c0-7.324-5.95-13.275-13.275-13.275c-5.188 0-9.768 3.052-11.904 7.478l-30.976-6.562c-.916-.154-1.832 0-2.443.458c-.763.458-1.22 1.22-1.371 2.136l-9.464 44.558c-19.837.612-37.692 6.562-50.662 15.872a18.74 18.74 0 0 0-12.971-5.188c-10.377 0-18.617 8.391-18.617 18.617c0 7.629 4.577 14.037 10.988 16.939a33.6 33.6 0 0 0-.458 5.646c0 28.686 33.42 52.036 74.621 52.036c41.202 0 74.622-23.196 74.622-52.036a35 35 0 0 0-.458-5.646c6.408-2.902 10.985-9.464 10.985-17.093M85.272 142.495c0-7.324 5.95-13.275 13.278-13.275c7.324 0 13.275 5.95 13.275 13.275s-5.95 13.278-13.275 13.278c-7.327.15-13.278-5.953-13.278-13.278m74.317 35.251c-9.156 9.157-26.553 9.768-31.588 9.768c-5.188 0-22.584-.765-31.59-9.768c-1.371-1.373-1.371-3.51 0-4.883c1.374-1.371 3.51-1.371 4.884 0c5.8 5.8 18.008 7.782 26.706 7.782s21.058-1.983 26.704-7.782c1.374-1.371 3.51-1.371 4.884 0c1.22 1.373 1.22 3.51 0 4.883m-2.443-21.822c-7.325 0-13.275-5.95-13.275-13.275s5.95-13.275 13.275-13.275c7.327 0 13.277 5.95 13.277 13.275c0 7.17-5.95 13.275-13.277 13.275", fill: 0xFFFFFFFF),
      ]
    ),
    "tiktok": SocialBrandLogo(
      viewBox: "0 0 256 290",
      nodes: [
        SocialBrandShape(d: "M189.72 104.421c18.678 13.345 41.56 21.197 66.273 21.197v-47.53a67 67 0 0 1-13.918-1.456v37.413c-24.711 0-47.59-7.851-66.272-21.195v96.996c0 48.523-39.356 87.855-87.9 87.855c-18.113 0-34.949-5.473-48.934-14.86c15.962 16.313 38.222 26.432 62.848 26.432c48.548 0 87.905-39.332 87.905-87.857v-96.995zm17.17-47.952c-9.546-10.423-15.814-23.893-17.17-38.785v-6.113h-13.189c3.32 18.927 14.644 35.097 30.358 44.898M69.673 225.607a40 40 0 0 1-8.203-24.33c0-22.192 18.001-40.186 40.21-40.186a40.3 40.3 0 0 1 12.197 1.883v-48.593c-4.61-.631-9.262-.9-13.912-.801v37.822a40.3 40.3 0 0 0-12.203-1.882c-22.208 0-40.208 17.992-40.208 40.187c0 15.694 8.997 29.281 22.119 35.9", fill: 0xFFFF004F),
        SocialBrandShape(d: "M175.803 92.849c18.683 13.344 41.56 21.195 66.272 21.195V76.631c-13.794-2.937-26.005-10.141-35.186-20.162c-15.715-9.802-27.038-25.972-30.358-44.898h-34.643v189.843c-.079 22.132-18.049 40.052-40.21 40.052c-13.058 0-24.66-6.221-32.007-15.86c-13.12-6.618-22.118-20.206-22.118-35.898c0-22.193 18-40.187 40.208-40.187c4.255 0 8.356.662 12.203 1.882v-37.822c-47.692.985-86.047 39.933-86.047 87.834c0 23.912 9.551 45.589 25.053 61.428c13.985 9.385 30.82 14.86 48.934 14.86c48.545 0 87.9-39.335 87.9-87.857z", fill: 0xFF000000),
        SocialBrandShape(d: "M242.075 76.63V66.516a66.3 66.3 0 0 1-35.186-10.047a66.47 66.47 0 0 0 35.186 20.163M176.53 11.57a68 68 0 0 1-.728-5.457V0h-47.834v189.845c-.076 22.13-18.046 40.05-40.208 40.05a40.06 40.06 0 0 1-18.09-4.287c7.347 9.637 18.949 15.857 32.007 15.857c22.16 0 40.132-17.918 40.21-40.05V11.571zM99.966 113.58v-10.769a89 89 0 0 0-12.061-.818C39.355 101.993 0 141.327 0 189.845c0 30.419 15.467 57.227 38.971 72.996c-15.502-15.838-25.053-37.516-25.053-61.427c0-47.9 38.354-86.848 86.048-87.833", fill: 0xFF00F2EA),
      ]
    ),
    "instagram": SocialBrandLogo(
      viewBox: "0 0 256 256",
      nodes: [
        SocialBrandShape(d: "M128 23.064c34.177 0 38.225.13 51.722.745c12.48.57 19.258 2.655 23.769 4.408c5.974 2.322 10.238 5.096 14.717 9.575s7.253 8.743 9.575 14.717c1.753 4.511 3.838 11.289 4.408 23.768c.615 13.498.745 17.546.745 51.723s-.13 38.226-.745 51.723c-.57 12.48-2.655 19.257-4.408 23.768c-2.322 5.974-5.096 10.239-9.575 14.718s-8.743 7.253-14.717 9.574c-4.511 1.753-11.289 3.839-23.769 4.408c-13.495.616-17.543.746-51.722.746s-38.228-.13-51.723-.746c-12.48-.57-19.257-2.655-23.768-4.408c-5.974-2.321-10.239-5.095-14.718-9.574c-4.479-4.48-7.253-8.744-9.574-14.718c-1.753-4.51-3.839-11.288-4.408-23.768c-.616-13.497-.746-17.545-.746-51.723s.13-38.225.746-51.722c.57-12.48 2.655-19.258 4.408-23.769c2.321-5.974 5.095-10.238 9.574-14.717c4.48-4.48 8.744-7.253 14.718-9.575c4.51-1.753 11.288-3.838 23.768-4.408c13.497-.615 17.545-.745 51.723-.745M128 0C93.237 0 88.878.147 75.226.77c-13.625.622-22.93 2.786-31.071 5.95c-8.418 3.271-15.556 7.648-22.672 14.764S9.991 35.738 6.72 44.155C3.555 52.297 1.392 61.602.77 75.226C.147 88.878 0 93.237 0 128s.147 39.122.77 52.774c.622 13.625 2.785 22.93 5.95 31.071c3.27 8.417 7.647 15.556 14.763 22.672s14.254 11.492 22.672 14.763c8.142 3.165 17.446 5.328 31.07 5.95c13.653.623 18.012.77 52.775.77s39.122-.147 52.774-.77c13.624-.622 22.929-2.785 31.07-5.95c8.418-3.27 15.556-7.647 22.672-14.763s11.493-14.254 14.764-22.672c3.164-8.142 5.328-17.446 5.95-31.07c.623-13.653.77-18.012.77-52.775s-.147-39.122-.77-52.774c-.622-13.624-2.786-22.929-5.95-31.07c-3.271-8.418-7.648-15.556-14.764-22.672S220.262 9.99 211.845 6.72c-8.142-3.164-17.447-5.328-31.071-5.95C167.122.147 162.763 0 128 0m0 62.27c-36.302 0-65.73 29.43-65.73 65.73s29.428 65.73 65.73 65.73c36.301 0 65.73-29.428 65.73-65.73c0-36.301-29.429-65.73-65.73-65.73m0 108.397c-23.564 0-42.667-19.103-42.667-42.667S104.436 85.333 128 85.333s42.667 19.103 42.667 42.667s-19.103 42.667-42.667 42.667m83.686-110.994c0 8.484-6.876 15.36-15.36 15.36s-15.36-6.876-15.36-15.36s6.877-15.36 15.36-15.36s15.36 6.877 15.36 15.36", fill: 0xFF0A0A08),
      ]
    ),
    "telegram": SocialBrandLogo(
      viewBox: "0 0 256 256",
      nodes: [
        SocialBrandShape(d: "M128 0C94.06 0 61.48 13.494 37.5 37.49A128.04 128.04 0 0 0 0 128c0 33.934 13.5 66.514 37.5 90.51C61.48 242.506 94.06 256 128 256s66.52-13.494 90.5-37.49c24-23.996 37.5-56.576 37.5-90.51s-13.5-66.514-37.5-90.51C194.52 13.494 161.94 0 128 0", gradient: "SVG6DaOZcwt"),
        SocialBrandShape(d: "M57.94 126.648q55.98-24.384 74.64-32.152c35.56-14.786 42.94-17.354 47.76-17.441c1.06-.017 3.42.245 4.96 1.49c1.28 1.05 1.64 2.47 1.82 3.467c.16.996.38 3.266.2 5.038c-1.92 20.24-10.26 69.356-14.5 92.026c-1.78 9.592-5.32 12.808-8.74 13.122c-7.44.684-13.08-4.912-20.28-9.63c-11.26-7.386-17.62-11.982-28.56-19.188c-12.64-8.328-4.44-12.906 2.76-20.386c1.88-1.958 34.64-31.748 35.26-34.45c.08-.338.16-1.598-.6-2.262c-.74-.666-1.84-.438-2.64-.258c-1.14.256-19.12 12.152-54 35.686c-5.1 3.508-9.72 5.218-13.88 5.128c-4.56-.098-13.36-2.584-19.9-4.708c-8-2.606-14.38-3.984-13.82-8.41c.28-2.304 3.46-4.662 9.52-7.072", fill: 0xFFFFFFFF),
      ],
      gradients: [SocialBrandGradient(id: "SVG6DaOZcwt", x1: 0.5, y1: 0.0, x2: 0.5, y2: 1.0, stops: [SocialBrandStop(at: 0.0, argb: 0xFF2AABEE), SocialBrandStop(at: 1.0, argb: 0xFF229ED9)])]
    ),
    "whatsapp": SocialBrandLogo(
      viewBox: "0 0 256 258",
      nodes: [
        SocialBrandShape(d: "M5.463 127.456c-.006 21.677 5.658 42.843 16.428 61.499L4.433 252.697l65.232-17.104a123 123 0 0 0 58.8 14.97h.054c67.815 0 123.018-55.183 123.047-123.01c.013-32.867-12.775-63.773-36.009-87.025c-23.23-23.25-54.125-36.061-87.043-36.076c-67.823 0-123.022 55.18-123.05 123.004", gradient: "SVGK3KZq49U"),
        SocialBrandShape(d: "M1.07 127.416c-.007 22.457 5.86 44.38 17.014 63.704L0 257.147l67.571-17.717c18.618 10.151 39.58 15.503 60.91 15.511h.055c70.248 0 127.434-57.168 127.464-127.423c.012-34.048-13.236-66.065-37.3-90.15C194.633 13.286 162.633.014 128.536 0C58.276 0 1.099 57.16 1.071 127.416m40.24 60.376l-2.523-4.005c-10.606-16.864-16.204-36.352-16.196-56.363C22.614 69.029 70.138 21.52 128.576 21.52c28.3.012 54.896 11.044 74.9 31.06c20.003 20.018 31.01 46.628 31.003 74.93c-.026 58.395-47.551 105.91-105.943 105.91h-.042c-19.013-.01-37.66-5.116-53.922-14.765l-3.87-2.295l-40.098 10.513z", gradient: "SVGefMkoEOd"),
        SocialBrandShape(d: "M96.678 74.148c-2.386-5.303-4.897-5.41-7.166-5.503c-1.858-.08-3.982-.074-6.104-.074c-2.124 0-5.575.799-8.492 3.984c-2.92 3.188-11.148 10.892-11.148 26.561s11.413 30.813 13.004 32.94c1.593 2.123 22.033 35.307 54.405 48.073c26.904 10.609 32.379 8.499 38.218 7.967c5.84-.53 18.844-7.702 21.497-15.139c2.655-7.436 2.655-13.81 1.859-15.142c-.796-1.327-2.92-2.124-6.105-3.716s-18.844-9.298-21.763-10.361c-2.92-1.062-5.043-1.592-7.167 1.597c-2.124 3.184-8.223 10.356-10.082 12.48c-1.857 2.129-3.716 2.394-6.9.801c-3.187-1.598-13.444-4.957-25.613-15.806c-9.468-8.442-15.86-18.867-17.718-22.056c-1.858-3.184-.199-4.91 1.398-6.497c1.431-1.427 3.186-3.719 4.78-5.578c1.588-1.86 2.118-3.187 3.18-5.311c1.063-2.126.531-3.986-.264-5.579c-.798-1.593-6.987-17.343-9.819-23.64", fill: 0xFFFFFFFF),
      ],
      gradients: [SocialBrandGradient(id: "SVGK3KZq49U", x1: 0.5, y1: 1.0, x2: 0.5, y2: 0.0, stops: [SocialBrandStop(at: 0.0, argb: 0xFF1FAF38), SocialBrandStop(at: 1.0, argb: 0xFF60D669)]), SocialBrandGradient(id: "SVGefMkoEOd", x1: 0.5, y1: 1.0, x2: 0.5, y2: 0.0, stops: [SocialBrandStop(at: 0.0, argb: 0xFFF9F9F9), SocialBrandStop(at: 1.0, argb: 0xFFFFFFFF)])]
    ),
    "bitbucket": SocialBrandLogo(
      viewBox: "0 0 256 231",
      nodes: [
        SocialBrandShape(d: "M8.308 0A8.202 8.202 0 0 0 .106 9.516l34.819 211.373a11.155 11.155 0 0 0 10.909 9.31h167.04a8.2 8.2 0 0 0 8.201-6.89l34.82-213.752a8.202 8.202 0 0 0-8.203-9.514zm146.616 152.768h-53.315l-14.436-75.42h80.67z", fill: 0xFF2684FF),
        SocialBrandShape(d: "M244.61 77.242h-76.916l-12.909 75.36h-53.272l-62.902 74.663a11.1 11.1 0 0 0 7.171 2.704H212.73a8.196 8.196 0 0 0 8.196-6.884z", gradient: "SVGR9diIphF"),
      ],
      gradients: [SocialBrandGradient(id: "SVGR9diIphF", x1: 1.08633, y1: 0.13818, x2: 0.46927, y2: 0.78776, stops: [SocialBrandStop(at: 0.18, argb: 0xFF0052CC), SocialBrandStop(at: 1.0, argb: 0xFF2684FF)])]
    ),
    "auth0": SocialBrandLogo(
      viewBox: "0 0 256 285",
      nodes: [
        SocialBrandShape(d: "M220.412 0h-92.415l28.562 89.006h92.416l-74.77 53.077l28.57 89.511c48.128-35.06 63.854-88.12 46.208-142.588zM7.018 89.006h92.416L127.997 0H35.589zc-17.655 54.468-1.92 107.529 46.207 142.588l28.563-89.51zm46.208 142.588l74.77 52.97l74.77-52.97l-74.77-53.847z", fill: 0xFF000000),
      ]
    ),
    "okta": SocialBrandLogo(
      viewBox: "0 0 256 256",
      nodes: [
        SocialBrandShape(d: "m140.844 1.778l-5.266 64.853a66 66 0 0 0-7.542-.427c-3.203 0-6.334.214-9.393.712l-2.99-31.432a1.72 1.72 0 0 1 1.709-1.848h5.337l-2.562-31.787C120.066.853 120.848 0 121.774 0h17.434c.996 0 1.779.853 1.636 1.849zm-43.976 3.2c-.285-.925-1.281-1.494-2.206-1.138L78.295 9.813c-.925.356-1.352 1.423-.925 2.276l13.307 29.013l-5.052 1.85c-.926.355-1.352 1.421-.926 2.275l13.592 28.515a61 61 0 0 1 15.868-6.044L96.94 4.978zM56.734 23.04l37.643 53.049c-4.768 3.129-9.108 6.827-12.809 11.093L59.011 64.996a1.72 1.72 0 0 1 .071-2.49l4.127-3.413L40.794 36.41c-.711-.711-.64-1.849.142-2.489l13.307-11.164c.783-.64 1.85-.498 2.42.284zM25.139 53.76c-.783-.569-1.921-.284-2.42.569l-8.68 15.075c-.499.854-.143 1.92.71 2.347L43.64 85.404l-2.704 4.623c-.498.853-.142 1.99.783 2.346l28.749 13.156a60.2 60.2 0 0 1 8.254-14.791zM3.862 94.72c.143-.996 1.139-1.564 2.064-1.351l62.976 16.427a62.3 62.3 0 0 0-2.704 16.782l-31.524-2.56a1.642 1.642 0 0 1-1.494-1.991l.925-5.263l-31.808-2.986c-.996-.071-1.637-.996-1.495-1.991l2.99-17.138zm-2.348 42.524c-.996.072-1.637.996-1.494 1.992l3.06 17.137c.142.996 1.138 1.565 2.063 1.351l30.883-8.035l.925 5.262c.143.996 1.139 1.565 2.064 1.351l30.456-8.39c-1.779-5.263-2.917-10.88-3.202-16.64l-64.826 5.972zM11.62 182.33c-.498-.853-.143-1.92.711-2.347l58.778-27.875c2.206 5.262 5.195 10.169 8.753 14.577L54.1 185.031c-.783.569-1.921.356-2.42-.498l-2.704-4.693l-26.257 18.133c-.783.57-1.922.285-2.42-.569l-8.752-15.075zm71.23-12.231L37.094 216.39c-.712.711-.64 1.849.142 2.489l13.378 11.164c.783.64 1.85.498 2.42-.284l18.501-26.027l4.127 3.485c.783.64 1.922.498 2.49-.356l17.933-26.026c-4.839-2.987-9.322-6.614-13.165-10.738zm-9.037 74.31c-.925-.355-1.352-1.421-.925-2.275L100 182.97c4.98 2.56 10.389 4.48 16.01 5.547l-7.97 30.577c-.213.925-1.28 1.494-2.205 1.138l-5.052-1.849l-8.468 30.791c-.285.925-1.281 1.494-2.206 1.138l-16.367-5.973zm46.68-55.11l-5.265 64.853c-.071.996.711 1.849 1.637 1.849h17.434c.996 0 1.779-.853 1.636-1.849l-2.561-31.787h5.336a1.72 1.72 0 0 0 1.708-1.848l-2.988-31.432c-3.06.498-6.191.712-9.393.712c-2.562 0-5.053-.143-7.543-.498m62.763-175.574c.427-.924 0-1.92-.925-2.275l-16.366-5.973c-.926-.356-1.922.213-2.206 1.137l-8.468 30.791l-5.053-1.848c-.925-.356-1.921.213-2.206 1.137l-7.97 30.578c5.693 1.138 11.03 3.058 16.011 5.547zm35.722 25.814L173.222 85.83a62 62 0 0 0-13.165-10.738l17.933-26.026c.569-.783 1.707-.996 2.49-.356l4.127 3.485l18.502-26.027c.57-.782 1.708-.925 2.42-.285l13.377 11.165c.783.64.783 1.778.143 2.489zm24.764 36.409c.925-.427 1.21-1.494.711-2.347L235.7 58.524c-.498-.853-1.637-1.066-2.42-.568l-26.257 18.133l-2.704-4.622c-.499-.854-1.637-1.138-2.42-.498l-25.76 18.347c3.558 4.408 6.476 9.315 8.753 14.577l58.778-27.875zm9.25 23.609l2.99 17.137c.142.996-.499 1.85-1.495 1.991l-64.826 6.045c-.285-5.831-1.424-11.378-3.203-16.64l30.457-8.391c.925-.285 1.921.355 2.063 1.35l.925 5.263l30.884-8.035c.925-.214 1.92.355 2.063 1.35zm-2.917 62.933c.925.213 1.921-.356 2.064-1.351L255.126 144c.143-.996-.498-1.849-1.494-1.991l-31.808-2.987l.925-5.262c.142-.996-.498-1.849-1.495-1.991l-31.523-2.56a62.3 62.3 0 0 1-2.704 16.782l62.976 16.427zM233.28 201.6c-.498.853-1.636 1.067-2.419.569l-53.583-36.978a60.2 60.2 0 0 0 8.254-14.791l28.749 13.156c.925.426 1.28 1.493.783 2.346l-2.704 4.622l28.89 13.654c.854.426 1.21 1.493.712 2.346zm-71.657-21.831l37.643 53.049c.57.782 1.708.924 2.42.284l13.306-11.164c.783-.64.783-1.778.143-2.49l-22.415-22.684l4.127-3.413c.783-.64.783-1.778.07-2.489l-22.557-22.186c-3.771 4.266-8.04 8.035-12.808 11.093zm-.356 72.249c-.925.355-1.921-.214-2.206-1.138l-17.22-62.72a61 61 0 0 0 15.868-6.044l13.592 28.515c.426.925 0 1.991-.926 2.276l-5.052 1.849l13.307 29.013c.427.924 0 1.92-.925 2.275l-16.367 5.974z", fill: 0xFF000000),
      ]
    ),
  ]

  static let oxyViewBox = "80.58 263.58 1009.84 1002.84"
  static let oxyOuter = "M520.4336 284.25c-48.73438 5.57422-93.89844 40.73047-120.91016 93.60938-13.57422 26.72656-22.57813 60.8828-24.4375 92.32421l-.85547 15.29297-12.29297-6.28906c-34.8711-17.72266-66.16797-25.4414-103.75781-25.58203-33.15625-.14453-56.59375 4.85937-81.3164 17.14844-37.73048 18.86718-61.59767 48.16406-72.46095 88.60937-4 15.0039-4.42968 47.30469-.85546 63.59766 8.28906 36.8711 26.72656 70.74218 54.30859 99.46875 13.71875 14.14843 36.01562 32.30078 48.01953 39.01562 3.14453 1.85938 5.85938 3.71485 5.85938 4.14453 0 .4297-2.57422 2.28907-5.71875 4.14454-12.28907 7.0039-34.29688 25.01171-47.875 39.16015-59.88282 62.16797-74.60157 144.77344-36.30079 203.51172 21.4375 32.8711 55.3086 54.3086 99.1836 62.88281 17.57812 3.42969 53.44922 3.42969 72.74219 0 23.72656-4.28906 45.44921-11.57422 67.88671-22.86719l13.00391-6.57421v8.28906c0 19.15234 4.85938 46.44922 12.29297 68.88672 29.72656 90.03515 106.32812 140.6289 182.64453 120.76172 35.44531-9.28907 69.3164-35.15625 92.32422-70.7422 19.72266-30.58202 33.01562-72.60155 35.30078-111.7578l.85938-15.15235 12.71875 6.4336c36.01562 18.0078 66.74218 25.4375 105.47265 25.29687 36.15625-.14453 62.59766-6.86328 90.75-23.29687 14.71875-8.57422 36.30078-29.8711 44.875-44.16016 14.00781-23.29688 19.00781-41.875 19.15234-70.3164.14063-29.15235-3.85937-46.16016-17.57812-75.31641-16.57813-35.01563-49.02344-71.17188-83.17969-92.32422-5.28515-3.28516-9.71875-6.28906-9.71875-6.71484 0-.4297 4.4336-3.4297 9.71875-6.71875 24.15235-15.00391 52.45313-42.44532 68.17188-66.16797 25.4375-38.16016 36.8711-79.32032 32.30078-116.6211-7.71875-62.16797-52.02344-106.75781-119.48047-120.05078-19.00781-3.85547-54.8789-3.57031-75.7461.57422-21.72265 4.28516-39.73046 10.28906-60.30859 20.29297l-17.57812 8.4336v-8.14844c0-40.30079-16.57813-91.89454-40.16016-125.33594-27.72656-39.01563-64.88281-62.45313-107.61719-67.88672-12.71875-1.57031-14.14843-1.57031-29.4375.14453zm0 0"
  static let oxyInner = "M347.55328 964.6769c-49.26953 3.6211-93.6914-5.95703-133.25781-28.73437-36.3789-20.9414-67.09375-49.97656-92.14453-87.10547-23.0039-34.08984-41.0586-73.63281-54.16407-118.63281-12.41406-42.61719-20.35937-87.60156-23.83984-134.94922-3.27734-44.58203-1.6836-90.02734 4.78125-136.34375 6.73828-48.27734 19.41406-92.66406 38.02344-133.15625 19.95703-43.41797 46.86719-79.98047 80.73047-109.6875 38.33984-33.63672 84.80078-52.46094 139.38281-56.46875 54.17969-3.98437 101.57031 7.91797 142.17969 35.69922 35.92187 24.57422 65.29687 57.1836 88.13281 97.82031 20.57031 36.60938 36.33203 77.66797 47.28516 123.17969 10.30078 42.79687 17.04297 85.88672 20.23047 129.25781 3.62109 49.26953 2.11718 96.4414-4.51563 141.52344-6.98438 47.47266-19.98828 90.26563-39.00781 128.375-20.59375 41.27344-48.125 75.05078-82.58594 101.33594-36.99219 28.21093-80.73828 44.17578-131.23047 47.88672zm-10.72656-145.91796c21.5625-1.58594 39.30469-7.6875 53.22656-18.30469 16.45313-12.55078 29.91797-29.32813 40.40235-50.33203 12.0625-24.16797 20.44921-52.28125 25.16796-84.33984 5.06641-34.44922 6.1836-70.94922 3.35157-109.5-2.60547-35.4375-8.125-70.6875-16.5625-105.75-7.78907-32.34766-18.65235-60.9297-32.58985-85.7422-11.67578-20.77734-26.07422-37.02343-43.19531-48.73827-12.42969-8.50391-28.71094-12.01563-48.83984-10.53516-21.97657 1.61328-39.85157 8.46094-53.6172 20.53516-18.24218 16.0039-33 36.27343-44.27343 60.80468-12.61719 27.45313-21.30469 58.21485-26.0625 92.28125-5.02734 36.03516-6.28516 71.16407-3.76953 105.39454 2.72656 37.09375 8.85937 72.01171 18.39453 104.7539 8.84375 30.35938 20.5039 56.26563 34.97656 77.71875 12.42188 18.41016 27.03907 32.45703 43.84766 42.13281 13.6211 7.83985 30.13672 11.04688 49.54297 9.6211zm-13.76953-326.00781c5.33594-.39063 10.48047-1.96094 15.4336-4.70313 4.35155-2.41016 7.85546-5.32812 10.51171-8.75-1.22266 1.57422-2.5664 4.92188-4.03125 10.05078-2.5625 8.94922-4.1836 19.3789-4.86328 31.29688-.8086 14.15625-.6875 28.37109.36328 42.64453 1.21875 16.58984 3.5039 33.11328 6.86328 49.57031 3.08594 15.1289 6.90234 28.3125 11.44531 39.55078 2.89844 7.16016 5.48828 11.98047 7.77735 14.46094-2.85547-3.09375-6.64844-5.66797-11.38672-7.71875-6.2461-2.70703-12.67578-3.8164-19.28125-3.32813-7.82422.57422-15.04688 3.29688-21.66797 8.17188-4.82812 3.55469-8.26953 7.39844-10.32031 11.53516 3.17578-6.39844 5.63672-14.89063 7.38672-25.46875 2.29687-13.86329 3.46093-28.15625 3.49218-42.88282.03907-16.83593-.33203-30.52734-1.10546-41.07031-.91016-12.3711-2.70313-25.53906-5.37891-39.4961-2.34766-12.23046-5.45313-23.22265-9.3164-32.97656-2.39454-6.03515-4.7461-10.35547-7.0625-12.96093 3.26952 3.67968 7.53906 6.64453 12.80859 8.88671 6.05859 2.57813 12.17187 3.64063 18.33203 3.1875zm-10.72266-145.91797c17.42188-1.28125 33.98047 1.41797 49.6836 8.10156 14.90624 6.34375 28.0078 15.8711 39.29687 28.58594 13.73047 15.45703 24.95703 34.1914 33.67969 56.20703 7.2539 18.29687 12.91797 38.07031 16.99218 59.32812 3.7461 19.52735 6.28125 38.30469 7.60547 56.33203 1.04688 14.22266 1.54688 31.59766 1.5 52.1211-.05078 22.63672-1.87109 44.78515-5.45312 66.44531-4.1289 24.9414-11.01563 47.13672-20.65625 66.58203-8.46094 17.0586-19.80078 30.82422-34.02735 41.29297-16.01953 11.78906-34.1328 18.42969-54.33984 19.91406-17.30078 1.26953-33.82812-1.5039-49.57422-8.32031-14.23828-6.16406-26.9336-15.30078-38.08984-27.40625-14.3164-15.54297-26.2539-35.1211-35.8086-58.74219-7.90234-19.54297-14.29296-41.26562-19.16796-65.17187-4.60547-22.57422-7.7461-45.26953-9.42578-68.08594-1.51563-20.6289-1.6875-41.19922-.51563-61.71484 1.30078-22.75391 4.72266-43.82032 10.26953-63.20313 6.63672-23.19922 16.32422-43.01562 29.0625-59.44531 9.63672-12.42969 21.04688-22.29297 34.23828-29.59766 13.78906-7.63672 28.69922-12.04687 44.73047-13.22265zm0 0"
  static let oxyLetters = "M342.19 891.70425c-34.34375 2.53125-64.8125-3.85547-91.40625-19.15625-26.59375-15.3125-49.26172-36.85156-68-64.625-18.73047-27.78125-33.58594-60.5039-44.5625-98.17188-10.96875-37.67578-18.0039-77.625-21.10938-119.84375-2.89453-39.40625-1.46874-79.6953 4.28126-120.875 5.75-41.17578 16.42578-78.75 32.03124-112.71875 15.61329-33.97656 36.44532-62.39453 62.5-85.25 26.05079-22.85156 58.21875-35.6875 96.5-38.5 37.14454-2.72656 68.97657 4.98047 95.5 23.125 26.51954 18.13672 48.40625 42.5625 65.65625 73.28126 17.25782 30.71093 30.57032 65.53125 39.9375 104.46875 9.375 38.92968 15.50782 78.09375 18.40626 117.5 3.22656 43.90625 1.91406 85.74609-3.9375 125.51562-5.84375 39.76172-16.53907 75.21094-32.07813 106.34375-15.54297 31.13672-36.04297 56.41406-61.5 75.82813-25.44922 19.40625-56.1875 30.42968-92.21875 33.07812zm-24.5-471.89063c-10.69922.78125-19.53906 5.67188-26.51563 14.67188-6.98046 8.99219-12.49609 20.57031-16.54687 34.73438-4.04297 14.16796-6.5625 29.92187-7.5625 47.26562-.99219 17.33594-.84375 34.73047.4375 52.1875 1.44531 19.69922 4.16016 39.30469 8.14063 58.8125 3.98828 19.51172 9.09375 36.96484 15.3125 52.35938 6.22656 15.39843 13.49218 27.60156 21.79687 36.60937 8.30078 9 17.80078 13.10938 28.5 12.32813 12.38281-.91407 21.78125-7.83204 28.1875-20.75 6.40625-12.91407 11.07813-28.25391 14.01563-46.01563 2.9453-17.75781 4.4414-35.97656 4.48437-54.65625.03906-18.6875-.39844-34.21875-1.3125-46.59375-1.11719-15.19531-3.28125-31.17188-6.5-47.92188-3.21094-16.75-7.59375-32.1328-13.15625-46.15625-5.55469-14.01953-12.33984-25.54687-20.35938-34.57812-8.02343-9.03125-17.66406-13.1289-28.92187-12.29688z"
}
#endif
