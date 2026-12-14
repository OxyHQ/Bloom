// `ActionBar` and `Action`: a post's engagement bar, as src/engagement-bar draws it today: a
// row with no gap that bleeds 6 pt each side; each action a pill (padding 6 × 2) of a glyph and
// its count 4 pt apart; at rest `textSecondary`, active the tone's `<tone>SubtleForeground`
// (count at 600); pressed, the tone's `<tone>Subtle` behind it; a light impact on press;
// counts compact past 999 (`1.2K`), 0 hidden; a hit area 8 pt wider each side. An action that asks
// pops its glyph when a press turns it on (`.popOnActivate()`) and rolls its count to the value the
// press brought (`.rollCount()`).
#if canImport(SwiftUI)
import SwiftUI
import Foundation

/// How a bar draws its actions (Android's `EngagementLook`): the glyph's and the count's sizes, stacked (a video's column), white over
/// media, zero counts shown.
struct EngagementLook: Sendable, Equatable {
  var icon: Tokens.IconSize = .md
  var countSize = 13.0
  var vertical = false
  var onImage = false
  var showZero = false

  init() {}

  init(size: Tokens.ControlSize, axis: Tokens.Axis, tint: Tokens.EngagementBarTone, showZero: Bool) {
    icon = switch size {
    case .xs: .sm
    case .sm: Tokens.IconSize(points: 18)
    case .md: .md
    case .lg, .xl: .xl
    }
    countSize = switch size {
    case .xs: 12
    case .sm: 12
    default: 13
    }
    vertical = axis == .vertical
    onImage = tint == .onImage
    self.showZero = showZero
  }
}

private struct EngagementLookKey: EnvironmentKey { static let defaultValue = EngagementLook() }

extension EnvironmentValues {
  var bloomEngagementLook: EngagementLook {
    get { self[EngagementLookKey.self] }
    set { self[EngagementLookKey.self] = newValue }
  }
}

public struct ActionBar<Content: View, Trailing: View>: View {
  let content: Content
  let end: Trailing
  var format: ((Int) -> String)? = nil
  var controlSize: Tokens.ControlSize = .md
  var direction: Tokens.Axis = .horizontal
  var tone: Tokens.EngagementBarTone = .default
  var showZero = false

  public init(@ViewBuilder content: () -> Content) where Trailing == EmptyView {
    self.content = content()
    self.end = EmptyView()
  }

  init(content: Content, end: Trailing, format: ((Int) -> String)?) {
    self.content = content
    self.end = end
    self.format = format
  }

  /// `.trailing { Action(.bookmark, "Save") }`: actions at the bar's far end (the save).
  public func trailing<T: View>(@ViewBuilder _ end: () -> T) -> ActionBar<Content, T> {
    trailing(end())
  }

  /// `.trailing(PostMenuButton(…))`: a view at the bar's far end.
  public func trailing<T: View>(_ end: T) -> ActionBar<Content, T> {
    var bar = ActionBar<Content, T>(content: content, end: end, format: format)
    bar.controlSize = controlSize
    bar.direction = direction
    bar.tone = tone
    bar.showZero = showZero
    return bar
  }

  /// `.size(.lg)`: the glyphs and the counts (`xs` 16, `sm` 18, `md` 20, `lg` and `xl` 28).
  public func size(_ value: Tokens.ControlSize) -> Self { var b = self; b.controlSize = value; return b }
  /// `.axis(.vertical)`: the actions stacked 8 apart, centred, the trailing ones last (a video's column).
  public func axis(_ value: Tokens.Axis) -> Self { var b = self; b.direction = value; return b }
  /// `.tint(.onImage)`: white over media.
  public func tint(_ value: Tokens.EngagementBarTone) -> Self { var b = self; b.tone = value; return b }
  /// `.showZeroCounts()`: a count of 0 is written, not hidden.
  public func showZeroCounts(_ value: Bool = true) -> Self { var b = self; b.showZero = value; return b }

  /// `.countFormat(compactCount)`: how the bar's actions write their counts (the app's own).
  public func countFormat(_ format: @escaping (Int) -> String) -> Self { var b = self; b.format = format; return b }

  @ViewBuilder public var body: some View {
    let look = EngagementLook(size: controlSize, axis: direction, tint: tone, showZero: showZero)
    if look.vertical {
      SwiftUI.VStack(alignment: .center, spacing: 8) {
        content
        end
      }
      .environment(\.bloomCountFormat, format)
      .environment(\.bloomEngagementLook, look)
    } else {
      BloomFlexLayout(axis: .horizontal, gap: 0, align: .center) {
        content
        Spacer(minLength: 0)
        end
      }
      .padding(.horizontal, -6)
      .environment(\.bloomCountFormat, format)
      .environment(\.bloomEngagementLook, look)
    }
  }
}

struct CountFormatKey: EnvironmentKey {
  static var defaultValue: ((Int) -> String)? { nil }
}

extension EnvironmentValues {
  /// How an `Action` writes its count (`ActionBar.countFormat`); none: compact past 999.
  public var bloomCountFormat: ((Int) -> String)? {
    get { self[CountFormatKey.self] }
    set { self[CountFormatKey.self] = newValue }
  }
}

public struct Action: View {
  let glyph: Glyph
  let label: String
  var number: Int? = nil
  var isActive = false
  var tone: Tokens.EngagementTone = .primary
  var pops = false
  var rolls = false
  var busy = false
  var press: (@MainActor () -> Void)? = nil
  @Environment(\.bloomPalette) private var palette
  @Environment(\.bloomCountFormat) private var format
  @Environment(\.bloomEngagementLook) private var look
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  /// The pop's progress (1 at rest): it plays when a press turns the action on (`.popOnActivate()`).
  @State private var pop = 1.0
  @State private var pressedOn = false
  /// The count a press found: the count rolls when the press changes it (`.rollCount()`), never for a change no press made.
  @State private var pressedCount: Int? = nil

  public init(_ glyph: Glyph, _ label: String, _ value: Int? = nil) {
    self.glyph = glyph
    self.label = label
    self.number = value
  }

  public var body: some View {
    let resting = look.onImage ? SwiftUI.Color.white : palette.color(.muted)
    let ink = isActive ? palette.color("\(tone.rawValue)SubtleForeground") : resting
    let content = Stack(vertical: look.vertical) {
      if busy {
        // `.loading()`: Bloom's spinner, 16, in the resting colour, in the glyph's place.
        SpinnerIcon().size(16).tint(BloomColor(.muted)).frame(width: 20, height: 20)
      } else {
        Icon(glyph).size(look.icon)
          .modifier(PopEffect(t: pop, ring: ink))
      }
      if let number, number != 0 || look.showZero {
        // The count rolls as it changes (the new value in, the old one out: motion's `roll`).
        SwiftUI.Text(verbatim: format?(number) ?? Self.compact(number))
          .font(.custom(BloomTextStyle.interPostScriptName, size: look.countSize).weight(isActive ? .semibold : .regular).monospacedDigit())
          .contentTransition(.numericText(countsDown: (pressedCount ?? number) > number))
          .animation(rolls && pressedCount != nil && pressedCount != number && !reduceMotion ? Self.timing(EngagementMotion.roll) : nil, value: number)
      }
    }
    .foregroundStyle(ink)
    .transformEnvironment(\.bloomInk) { $0.foreground = isActive ? nil : look.onImage ? BloomColor(.white) : BloomColor(.muted) }
    .padding(.horizontal, 6)
    .padding(.vertical, 2)
    return content
      .bloomPress(.flat, in: Capsule(), haptic: .tap, pressedFill: "\(tone.rawValue)Subtle") {
        if busy { return }
        pressedOn = !isActive
        pressedCount = rolls ? number : nil
        press?()
      }
      .onChange(of: number) {
        // The roll is the press's: it has played once the count it brought is drawn.
        DispatchQueue.main.async { pressedCount = nil }
      }
      .onChange(of: isActive) { on in
        // The pop: a press that turned it on (not props arriving on: a liked post's first frame, a refetch), on `EngagementMotion.pop`,
        // never under Reduce Motion. Turned off (an unlike, or a like the server refused and the write rolled back), the glyph is at rest.
        if pops && on && pressedOn && !reduceMotion {
          var t = Transaction()
          t.disablesAnimations = true
          withTransaction(t) { pop = 0 }
          withAnimation(Self.timing(EngagementMotion.pop)) { pop = 1 }
        } else if pop < 1 {
          var t = Transaction()
          t.disablesAnimations = true
          withTransaction(t) { pop = 1 }
        }
        pressedOn = false
      }
      .contentShape(Rectangle().inset(by: -8))
      .accessibilityLabel(label)
      .accessibilityAddTraits(isActive ? [.isButton, .isSelected] : .isButton)
  }

  /// One of `EngagementMotion`'s motions as SwiftUI's timing curve.
  static func timing(_ motion: (duration: Double, curve: (Double, Double, Double, Double))) -> Animation {
    .timingCurve(motion.curve.0, motion.curve.1, motion.curve.2, motion.curve.3, duration: motion.duration)
  }

  /// Below 1000 as an integer; above, compact with at most one decimal (`formatCompactNumber`).
  static func compact(_ n: Int) -> String {
    if abs(n) < 1000 { return String(n) }
    return n.formatted(.number.notation(.compactName).precision(.fractionLength(0...1)).locale(Locale(identifier: "en_US")))
  }

  public func count(_ n: Int) -> Action { var a = self; a.number = n; return a }
  /// A `Float` count (a balance): its whole part, as the web's compact number shows it.
  public func count(_ n: Double) -> Action { count(n.isFinite ? Int(n.rounded(.towardZero)) : 0) }
  public func active(_ on: Bool) -> Action { var a = self; a.isActive = on; return a }
  public func tint(_ tone: Tokens.EngagementTone) -> Action { var a = self; a.tone = tone; return a }
  /// `.popOnActivate()`: the glyph pops when a press turns the action on (`EngagementAction`'s `popOnActivate`).
  public func popOnActivate(_ on: Bool = true) -> Action { var a = self; a.pops = on; return a }
  /// `.rollCount()`: the count rolls to the value a press brought (`EngagementAction`'s `rollCount`).
  public func rollCount(_ on: Bool = true) -> Action { var a = self; a.rolls = on; return a }
  /// `.loading(busy)`: the spinner in the glyph's place, and no press (`EngagementAction`'s `busy`).
  public func loading(_ on: Bool = true) -> Action { var a = self; a.busy = on; return a }
  /// `.onPress { … }` on an action: its press, with its paint and haptic.
  public func bloomOnPress(_ action: @escaping @MainActor () -> Void) -> Action { var a = self; a.press = action; return a }
}
/// An action's glyph and count: side by side 4 apart, or the count under the glyph in a stacked bar.
private struct Stack<Content: View>: View {
  let vertical: Bool
  @ViewBuilder let content: () -> Content
  var body: some View {
    if vertical {
      SwiftUI.VStack(spacing: 2, content: content)
    } else {
      SwiftUI.HStack(spacing: 4, content: content)
    }
  }
}

/// The engagement pop at `t` (0…1, `outExpo` over 300 ms): the glyph dips to 0.7 by 1/10,
/// swells to 1.2 by 4/10 and settles, as a ring bursts from 0.4 to 1.6 of it, fading.
struct PopEffect: ViewModifier, Animatable {
  nonisolated var t: Double
  let ring: SwiftUI.Color

  nonisolated var animatableData: Double {
    get { t }
    set { t = newValue }
  }

  /// `EngagementMotion`'s dip and swell (0.7, 1.2).
  static let dip = Double(EngagementMotion.dip)
  static let swell = Double(EngagementMotion.swell)

  static func scale(_ t: Double) -> Double {
    let dip = Self.dip
    let swell = Self.swell
    if t < 0.1 {
      let u = t / 0.1
      let eased = u < 0.5 ? 2 * u * u : 1 - pow(-2 * u + 2, 2) / 2
      return 1 - (1 - dip) * eased
    }
    if t < 0.4 { return dip + (swell - dip) * ((t - 0.1) / 0.3) }
    return swell - (swell - 1) * ((t - 0.4) / 0.6)
  }

  func body(content: Content) -> some View {
    content
      .scaleEffect(CGFloat(t < 1 ? Self.scale(t) : 1))
      .background {
        if t < 1 {
          Circle().stroke(ring.opacity(0.6 * (1 - t)), lineWidth: 2).scaleEffect(CGFloat(0.4 + 1.2 * t))
        }
      }
  }
}
#endif
