// Bloom's smaller controls and marks on SwiftUI, each as Android draws it:
//
// - `Slider($value, title)` (Slider.kt): the title (body medium) 8 over a 32-tall track (and 32 more over it for the value's chip);
//   a 6 rail (`.thickness`; by `.size` 4, 4, 6, 8) in the surface colour, the fill from the start to the thumb the tone's colour
//   falling to 12 % darker (or `.fillTint`), a 20 thumb (`.thumbSize`; 14, 16, 20, 24) in the card's fill with a hairline (the
//   input colour, the tone's while dragged) and an 8 dot in the fill's paint; the value (`.valueFormat`) in a 28-tall chip with its
//   arrow 8 over the thumb, lifted 2 while dragged (`.showsValue(false)` draws none). A press or drag writes the binding on
//   `.step`'s steps within `.bounds`, and where it comes to rest is `.onCommit`'s; VoiceOver's adjustment moves it `.keyboardStep`
//   and commits. Disabled: half opacity, no gesture.
// - `TimeField($time)` (DatePicker.kt): a typed hour and minute, 104 × 38 (`.size(.sm)` 96 × 32), 10 round, the card's fill, its
//   border the primary while it has focus. Its own draft while typing, committed on return or on leaving the field (a draft that
//   is not a time goes back to the value); a hardware arrow moves it `.step` minutes within `.bounds`. The value is the 24h
//   `"HH:mm"` (`nil` while empty); `.hourFormat("12h")` draws it as `2:30 PM`.
// - `RadioIndicator(selected)` (Checkbox.kt): the round mark of one choice, 16 across (14 `sm`, 20 `lg`): the card in a border
//   hairline, or selected the accent's gradient (500 to 600) with its edge, a white 25 % band along the top and a 37.5 % dot in
//   the accent's ink; the two cross-fade over 200 ms (CSS's `ease`) and the dot scales with them. A picture: the control around it
//   chooses.
// - `SVGIcon("M…", "0 0 24 24")` (Views.kt): path data in a view box, filled in the foreground, as large as its frame in the box's
//   own shape, centred.
// - `RawText(…)`: Bloom's `Text` (Kotlin draws it as `Text`): a string, or runs of strings and texts.
// - `SettingsValue(text)` (Settings.kt): a settings row's value field, 32 tall, 180 to 202 wide (it gives way to the row's title),
//   10 round, 6 in, on the popover fill, its text one line in body regular 4 from the start, in the foreground or (`.muted`) the
//   secondary text; `.icon` a 20 glyph before it in the secondary text. The row it trails owns the press.
// - `InlineMarkdown(source)` (Markdown.kt's `inlineMarkdownRuns`): the spans of a Markdown text as the runs of the `Text` it is in.
#if canImport(SwiftUI)
import SwiftUI

// ---- Slider ----------------------------------------------------------------------------------------

/// The slider's numbers (Slider.kt), no UI in them.
enum SliderMetrics {
  /// `raw` on the steps from `min` (none when `step` is 0), within the ends, with no floating-point drift (`sliderQuantize`).
  static func quantize(_ raw: Double, min lower: Double, max upper: Double, step: Double) -> Double {
    let top = Swift.max(lower, upper)
    guard step > 0 else { return Swift.min(Swift.max(raw, lower), top) }
    let snapped = lower + ((raw - lower) / step).rounded(.toNearestOrAwayFromZero) * step
    let places = decimals(step)
    let rounded: Double
    if places > 0 {
      let scale = pow(10, Double(places))
      rounded = (snapped * scale).rounded(.toNearestOrAwayFromZero) / scale
    } else {
      rounded = snapped
    }
    return Swift.min(Swift.max(rounded, lower), top)
  }

  /// How many decimal places `step` is written with (BigDecimal's scale, trailing zeros stripped).
  static func decimals(_ step: Double) -> Int {
    let text = "\(step)".lowercased()
    let parts = text.split(separator: "e", omittingEmptySubsequences: false)
    let exponent = parts.count > 1 ? Int(String(parts[1])) ?? 0 : 0
    let mantissa = parts.first.map(String.init) ?? ""
    let fraction = mantissa.split(separator: ".", omittingEmptySubsequences: false).dropFirst().first.map(String.init) ?? ""
    var digits = Array(fraction)
    while digits.last == "0" { digits.removeLast() }
    return Swift.max(0, digits.count - exponent)
  }

  /// `.size`'s rail and thumb.
  static func geometry(_ size: Tokens.ControlSize) -> (rail: Double, thumb: Double) {
    switch size {
    case .xs: (4, 14)
    case .sm: (4, 16)
    case .md: (6, 20)
    case .lg, .xl: (8, 24)
    }
  }

  /// The value as Kotlin's `toString()` writes it, `.0` dropped.
  static func plain(_ value: Double) -> String {
    let text = "\(value)"
    return text.hasSuffix(".0") ? String(text.dropLast(2)) : text
  }

  static let track = 32.0
  static let bubbleSpace = 32.0
}

/// `Slider($value, "Volume")`: the binding's number between `.bounds` on `.step`'s steps, with its value over the thumb.
public struct Slider: View {
  @Binding var value: Double
  let title: String
  var lower = 0.0
  var upper = 100.0
  var stepSize = 1.0
  var keyStep: Double? = nil
  var side: Tokens.ControlSize = .md
  var tone: Tokens.Tone = .accent
  var isDisabled = false
  var railThickness: Double? = nil
  var knobSize: Double? = nil
  var fillColor: BloomColor? = nil
  var trackColor: BloomColor? = nil
  var thumbColor: BloomColor? = nil
  var showsBubble = true
  var commit: (@MainActor (Double) -> Void)? = nil
  var format: (@MainActor (Double) -> String)? = nil
  @State private var dragging = false
  @Environment(\.bloomPalette) private var palette
  @Environment(\.layoutDirection) private var direction

  public init(_ value: Binding<Double>, _ title: String = "") {
    self._value = value
    self.title = title
  }

  public func bounds(_ min: Double, _ max: Double) -> Self { var s = self; s.lower = min; s.upper = max; return s }
  public func step(_ step: Double) -> Self { var s = self; s.stepSize = step; return s }
  public func keyboardStep(_ step: Double) -> Self { var s = self; s.keyStep = step; return s }
  public func size(_ size: Tokens.ControlSize) -> Self { var s = self; s.side = size; return s }
  public func tint(_ tone: Tokens.Tone) -> Self { var s = self; s.tone = tone; return s }
  public func disabled(_ value: Bool = true) -> Self { var s = self; s.isDisabled = value; return s }
  public func thickness(_ space: Tokens.Space) -> Self { var s = self; s.railThickness = space.value; return s }
  public func thickness(_ points: Double) -> Self { var s = self; s.railThickness = points; return s }
  public func thickness(_ text: String) -> Self { var s = self; s.railThickness = bloomSpacePoints(text); return s }
  public func thumbSize(_ space: Tokens.Space) -> Self { var s = self; s.knobSize = space.value; return s }
  public func thumbSize(_ points: Double) -> Self { var s = self; s.knobSize = points; return s }
  public func thumbSize(_ text: String) -> Self { var s = self; s.knobSize = bloomSpacePoints(text); return s }
  public func fillTint(_ color: BloomColor) -> Self { var s = self; s.fillColor = color; return s }
  public func trackTint(_ color: BloomColor) -> Self { var s = self; s.trackColor = color; return s }
  public func thumbTint(_ color: BloomColor) -> Self { var s = self; s.thumbColor = color; return s }
  public func showsValue(_ value: Bool = true) -> Self { var s = self; s.showsBubble = value; return s }
  /// `.onCommit { v in … }`: the value where a drag came to rest, a press, or VoiceOver's adjustment.
  public func onCommit(_ action: @escaping @MainActor (Double) -> Void) -> Self { var s = self; s.commit = action; return s }
  /// `.valueFormat { v in … }`: the value's text, in its chip and to VoiceOver.
  public func valueFormat(_ format: @escaping @MainActor (Double) -> String) -> Self { var s = self; s.format = format; return s }

  private func quantize(_ raw: Double) -> Double {
    SliderMetrics.quantize(raw, min: lower, max: upper, step: stepSize)
  }

  private func write(_ next: Double) {
    if next != value { value = next }
  }

  /// The value under `x` of a track `width` wide (from the right in a right-to-left layout).
  private func valueAt(_ x: CGFloat, width: CGFloat) -> Double {
    let f = width > 0 ? Swift.min(Swift.max(Double(x / width), 0), 1) : 0
    return quantize(lower + (direction == .rightToLeft ? 1 - f : f) * (upper - lower))
  }

  public var body: some View {
    let geometry = SliderMetrics.geometry(side)
    let rail = CGFloat(railThickness ?? geometry.rail)
    let knob = CGFloat(knobSize ?? geometry.thumb)
    let share = upper > lower ? Swift.min(Swift.max((value - lower) / (upper - lower), 0), 1) : 0
    let rtl = direction == .rightToLeft
    let toneColor = palette.resolved(Loading.role(tone))
    let black = BloomRGBA(red: 0, green: 0, blue: 0)
    let fill = fillColor.map { palette.resolved($0) } ?? toneColor
    let dot = thumbColor.map { palette.resolved($0) } ?? toneColor
    let fillEnd = fillColor == nil ? fill.mixed(with: black, 0.12) : fill
    let dotEnd = thumbColor == nil ? dot.mixed(with: black, 0.12) : dot
    let text = format?(value) ?? SliderMetrics.plain(value)
    let name = title
    let above = CGFloat(showsBubble ? SliderMetrics.bubbleSpace : 0)
    let track = CGFloat(SliderMetrics.track)

    SwiftUI.VStack(alignment: .leading, spacing: 8) {
      if !title.isEmpty {
        Text(title).bloomFont(.body).bloomWeight(.medium).bloomForeground(BloomColor(.foreground))
      }
      GeometryReader { box in
        let full = box.size.width
        let centre = full * CGFloat(rtl ? 1 - share : share)
        let railTop = above + (track - rail) / 2
        let thumbTop = above + (track - knob) / 2
        SwiftUI.ZStack(alignment: .topLeading) {
          // The rail, and the fill from the start to the thumb.
          Capsule()
            .fill(palette.color(trackColor ?? BloomColor(.surface)))
            .frame(width: full, height: rail)
            .overlay(alignment: rtl ? .trailing : .leading) {
              Capsule()
                .fill(SwiftUI.LinearGradient(colors: [fill.color, fillEnd.color], startPoint: .leading, endPoint: .trailing))
                .frame(width: full * CGFloat(share), height: rail)
            }
            .clipShape(Capsule())
            .offset(y: railTop)
          // The value's chip and its arrow, 8 over the thumb, centred on it.
          if showsBubble {
            SliderBubble(text: text)
              .frame(width: 200)
              .offset(x: centre - 100, y: thumbTop - 36 - (dragging ? 2 : 0))
          }
          Circle()
            .fill(palette.color(BloomColor(.card)))
            .overlay(Circle().strokeBorder(dragging ? toneColor.color : palette.color(BloomColor(.input)), lineWidth: 1))
            .overlay {
              Circle()
                .fill(SwiftUI.LinearGradient(colors: [dot.color, dotEnd.color], startPoint: .top, endPoint: .bottom))
                .frame(width: 8, height: 8)
            }
            .frame(width: knob, height: knob)
            .offset(x: centre - knob / 2, y: thumbTop)
        }
        .frame(width: full, height: box.size.height, alignment: .topLeading)
        .contentShape(Rectangle())
        .gesture(
          DragGesture(minimumDistance: 0)
            .onChanged { g in
              if !dragging { dragging = true }
              write(valueAt(g.location.x, width: full))
            }
            .onEnded { g in
              let next = valueAt(g.location.x, width: full)
              dragging = false
              write(next)
              commit?(next)
            },
          including: isDisabled ? .none : .all
        )
        .environment(\.layoutDirection, .leftToRight)
      }
      .frame(height: above + track)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .opacity(isDisabled ? 0.5 : 1)
    .animation(.easeOut(duration: 0.15), value: dragging)
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(name)
    .accessibilityValue(text)
    .accessibilityAdjustableAction { direction in
      guard !isDisabled else { return }
      let by = keyStep ?? stepSize
      let next = quantize(direction == .increment ? value + by : value - by)
      if next != value {
        value = next
        commit?(next)
      }
    }
  }
}

/// The value over the thumb: a 28-tall chip (at least 32 wide, 8 in) and its arrow, a square turned under it.
private struct SliderBubble: View {
  let text: String
  @Environment(\.bloomPalette) private var palette

  var body: some View {
    let card = palette.color(BloomColor(.card))
    let chip = RoundedRectangle(cornerRadius: 8, style: .circular)
    SwiftUI.ZStack(alignment: .bottom) {
      Text(text).bloomFont(.caption1).bloomWeight(.medium).bloomForeground(BloomColor(.foreground)).lines(1)
        .fixedSize()
        .padding(.horizontal, 8)
        .frame(minWidth: 32)
        .frame(height: 28)
        .background(card, in: chip)
        .overlay(chip.strokeBorder(palette.color(BloomColor(.input)), lineWidth: 1))
      Rectangle()
        .fill(card)
        .frame(width: 8, height: 8)
        .rotationEffect(.degrees(45))
        .offset(y: 4.5)
    }
    .frame(maxWidth: .infinity, alignment: .top)
    .allowsHitTesting(false)
  }
}

// ---- TimeField -------------------------------------------------------------------------------------

/// A time of day as the field reads and writes it (DatePicker.kt), no UI in it.
enum TimeFieldClock {
  private static func isDigit(_ c: Character) -> Bool { c.isASCII && c.isNumber }

  /// `"14:30"` → 870; `nil` for anything that is not `H:mm` or `HH:mm` within the day.
  static func minutes(_ value: String) -> Int? {
    let parts = value.trimmingCharacters(in: .whitespaces).split(separator: ":", omittingEmptySubsequences: false)
    guard parts.count == 2, (1...2).contains(parts[0].count), parts[1].count == 2,
          parts[0].allSatisfy(isDigit), parts[1].allSatisfy(isDigit),
          let h = Int(parts[0]), let m = Int(parts[1]), h <= 23, m <= 59 else { return nil }
    return h * 60 + m
  }

  /// 870 → `"14:30"`, wrapping within the day.
  static func text(_ minutes: Int) -> String {
    let wrapped = ((minutes % 1440) + 1440) % 1440
    return String(format: "%02d:%02d", wrapped / 60, wrapped % 60)
  }

  /// `"14:30"` → `"14:30"` (24h) or `"2:30 PM"` (12h).
  static func format(_ value: String, _ hourFormat: String) -> String {
    guard let m = minutes(value) else { return value }
    if hourFormat != "12h" { return text(m) }
    let h = m / 60
    let hour12 = h % 12 == 0 ? 12 : h % 12
    return String(format: "%d:%02d %@", hour12, m % 60, h < 12 ? "AM" : "PM")
  }

  /// What somebody typed → `"HH:mm"`, or `nil` (`9`, `930`, `9.30`, `9:3`, `0930`, `9 30`, `9pm`, `9:30 p.m.`, `21:30`).
  static func parse(_ typed: String) -> String? {
    let raw = typed.trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
    guard !raw.isEmpty else { return nil }
    // A trailing `am`/`pm` (dots optional), at the start or after something that is not a letter.
    var meridiem: String? = nil
    var rest = Substring(raw)
    for mark in ["a.m.", "a.m", "am.", "am", "p.m.", "p.m", "pm.", "pm"] where rest.hasSuffix(mark) {
      let before = rest.dropLast(mark.count)
      if let last = before.last, last >= "a" && last <= "z" { continue }
      meridiem = mark.hasPrefix("a") ? "am" : "pm"
      rest = before
      break
    }
    let digits = Array(rest.trimmingCharacters(in: .whitespacesAndNewlines))
    var hour: Int
    let minute: Int
    if let (h, m) = separated(digits) {
      hour = h
      minute = m
    } else if (3...4).contains(digits.count), digits.allSatisfy(isDigit) {
      hour = Int(String(digits.dropLast(2))) ?? 0
      minute = Int(String(digits.suffix(2))) ?? 0
    } else if (1...2).contains(digits.count), digits.allSatisfy(isDigit) {
      hour = Int(String(digits)) ?? 0
      minute = 0
    } else {
      return nil
    }
    if minute > 59 { return nil }
    if let meridiem {
      if hour < 1 || hour > 12 { return nil }
      hour = meridiem == "pm" ? hour % 12 + 12 : hour % 12
    } else if hour > 23 {
      return nil
    }
    return text(hour * 60 + minute)
  }

  /// `^(\d{1,2})\s*[:.\s]\s*(\d{1,2})$`: the hour, then the minutes (one digit is tens: `9:3` is 9:30).
  private static func separated(_ s: [Character]) -> (Int, Int)? {
    var i = 0
    while i < s.count, i < 2, isDigit(s[i]) { i += 1 }
    guard i > 0, i < s.count, !isDigit(s[i]) else { return nil }
    let hour = Int(String(s[0..<i])) ?? 0
    var marks = 0
    var gap = 0
    while i < s.count, s[i].isWhitespace || s[i] == ":" || s[i] == "." {
      if !s[i].isWhitespace { marks += 1 }
      gap += 1
      i += 1
    }
    guard gap > 0, marks <= 1 else { return nil }
    let start = i
    while i < s.count, isDigit(s[i]) { i += 1 }
    guard i == s.count, (1...2).contains(i - start) else { return nil }
    let tail = String(s[start..<i])
    return (hour, Int(tail.count == 1 ? tail + "0" : tail) ?? 0)
  }

  /// The nearest multiple of `step` minutes from midnight (`round` > 0 up, < 0 down), within `min`…`max`, never past the day's end.
  static func snap(_ value: String, step: Int, min lower: String?, max upper: String?, round: Int = 0) -> String? {
    guard let m = minutes(value) else { return nil }
    let size = Swift.max(1, step)
    let scaled = Double(m) / Double(size)
    let rounded = round > 0 ? scaled.rounded(.up) : round < 0 ? scaled.rounded(.down) : scaled.rounded(.toNearestOrAwayFromZero)
    var snapped = Int(rounded) * size
    let low = lower.flatMap(minutes)
    let high = upper.flatMap(minutes)
    if let low, let high, low > high { return nil }
    if let low, snapped < low { snapped = low }
    if let high, snapped > high { snapped = high }
    if snapped > 1439 { snapped = high ?? 1439 }
    if snapped < 0 { snapped = low ?? 0 }
    return text(snapped)
  }

  /// One arrow press: `direction × step` minutes, or the first time within the bounds when there is none; clamped.
  static func step(_ value: String?, direction: Int, step: Int, min lower: String?, max upper: String?) -> String? {
    let size = Swift.max(1, step)
    let low = lower.flatMap(minutes)
    let high = upper.flatMap(minutes)
    if let low, let high, low > high { return nil }
    guard let current = value.flatMap(minutes) else {
      return snap(text(direction > 0 ? low ?? 0 : high ?? 1439), step: size, min: lower, max: upper, round: direction)
    }
    var next = current + direction * size
    if let low, next < low { next = low }
    if let high, next > high { next = high }
    return text(Swift.min(Swift.max(next, 0), 1439))
  }
}

/// `TimeField($time)`: an hour and minute typed in a chip, the binding the 24h `"HH:mm"` or `nil`.
public struct TimeField: View {
  @Binding var selection: String?
  var lower: String? = nil
  var upper: String? = nil
  var stepMinutes = 1
  var clock = "24h"
  var side: Tokens.TimeFieldSize? = nil
  var prompt: String? = nil
  var isDisabled = false
  @State private var draft = ""
  @FocusState private var focused: Bool
  @Environment(\.bloomPalette) private var palette

  public init(_ selection: Binding<String?>) {
    self._selection = selection
  }

  /// `.bounds(min, max)`: the earliest and latest times (`"HH:mm"`), either open.
  public func bounds(_ min: String?, _ max: String?) -> Self { var t = self; t.lower = min; t.upper = max; return t }
  /// `.step(15)`: minutes per arrow press, and the grid a typed time snaps to.
  public func step(_ minutes: Int) -> Self { var t = self; t.stepMinutes = minutes; return t }
  public func step(_ minutes: Double) -> Self { step(Int(minutes.rounded())) }
  /// `.hourFormat("12h")`: how the time is drawn; the value stays 24h.
  public func hourFormat(_ format: String) -> Self { var t = self; t.clock = format; return t }
  public func size(_ size: Tokens.TimeFieldSize) -> Self { var t = self; t.side = size; return t }
  public func placeholder(_ text: String) -> Self { var t = self; t.prompt = text; return t }
  public func disabled(_ value: Bool = true) -> Self { var t = self; t.isDisabled = value; return t }

  /// The value, normalised (`nil` when it is not a time).
  private var value: String? { selection.flatMap(TimeFieldClock.minutes).map(TimeFieldClock.text) }
  private var shown: String { value.map { TimeFieldClock.format($0, clock) } ?? "" }

  private func write(_ next: String?) {
    draft = next.map { TimeFieldClock.format($0, clock) } ?? ""
    if next != value { selection = next }
  }

  private func commit() {
    if draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
      write(nil)
    } else if let next = TimeFieldClock.parse(draft).flatMap({ TimeFieldClock.snap($0, step: stepMinutes, min: lower, max: upper) }) {
      write(next)
    } else {
      draft = shown
    }
  }

  private func arrow(_ direction: Int) -> KeyPress.Result {
    if let next = TimeFieldClock.step(value, direction: direction, step: stepMinutes, min: lower, max: upper) { write(next) }
    return .handled
  }

  public var body: some View {
    let small = side == .sm
    let shape = RoundedRectangle(cornerRadius: 10, style: .circular)
    let placeholder = prompt ?? (clock == "12h" ? "--:-- --" : "--:--")
    let field = SwiftUI.TextField(
      "", text: $draft,
      prompt: SwiftUI.Text(verbatim: placeholder).foregroundStyle(palette.color(BloomColor(.muted))))
      .font(BloomTextStyle.step(small ? .body2 : .body, weight: 500).font)
      .foregroundStyle(palette.color(BloomColor(isDisabled ? .textTertiary : .foreground)))
      .tint(palette.color(BloomColor(.primary)))
      .lineLimit(1)
      .focused($focused)
      .disabled(isDisabled)
      .onSubmit {
        commit()
        focused = false
      }
      .onChange(of: focused) { was, now in
        if was && !now { commit() }
      }
      .onChange(of: shown, initial: true) { _, now in draft = now }
      .onKeyPress(.upArrow) { arrow(1) }
      .onKeyPress(.downArrow) { arrow(-1) }
      .onKeyPress(.escape) {
        draft = shown
        return .handled
      }
      .padding(.horizontal, 8)
      .frame(width: small ? 96 : 104, height: small ? 32 : 38)
      .background(palette.color(BloomColor(.card)), in: shape)
      .overlay(shape.strokeBorder(palette.color(BloomColor(focused ? .primary : .border)), lineWidth: 1))
      .opacity(isDisabled ? 0.5 : 1)
      .environment(\.layoutDirection, .leftToRight)
    #if os(iOS)
    field.keyboardType(clock == "12h" ? .default : .numbersAndPunctuation).submitLabel(.done)
    #else
    field
    #endif
  }
}

// ---- RadioIndicator --------------------------------------------------------------------------------

/// `RadioIndicator(selected)`: the round mark of one choice among several.
public struct RadioIndicator: View {
  let selected: Bool
  var side: Tokens.ControlSize = .md
  var isDisabled = false
  @Environment(\.bloomPalette) private var palette

  public init(_ selected: Bool) {
    self.selected = selected
  }

  public func size(_ size: Tokens.ControlSize) -> Self { var r = self; r.side = size; return r }
  /// Taken for the language's shape; the control that holds the mark draws its disabled state.
  public func disabled(_ value: Bool = true) -> Self { var r = self; r.isDisabled = value; return r }

  /// Its diameter by size: 14 (`xs`, `sm`), 16 (`md`), 20 (`lg`, `xl`).
  static func diameter(_ size: Tokens.ControlSize) -> Double {
    switch size {
    case .xs, .sm: 14
    case .md: 16
    case .lg, .xl: 20
    }
  }

  public var body: some View {
    let d = CGFloat(Self.diameter(side))
    let unit = d / 16
    let accent = palette.resolved(Loading.role(.accent))
    let darker = accent.mixed(with: BloomRGBA(red: 0, green: 0, blue: 0), 0.12)
    SwiftUI.ZStack {
      // The surface and its hairline, fading out as the accent fades in.
      Circle()
        .fill(palette.color(BloomColor(.card)))
        .overlay(Circle().inset(by: unit / 2).stroke(palette.color(BloomColor(.border)), lineWidth: unit))
        .opacity(selected ? 0 : 1)
      SwiftUI.ZStack {
        Circle().fill(SwiftUI.LinearGradient(colors: [accent.color, darker.color], startPoint: .top, endPoint: .bottom))
        Circle().inset(by: unit / 2).stroke(accent.color, lineWidth: unit)
        // The top highlight: a white 25 % band two units deep, inside the circle.
        Rectangle()
          .fill(SwiftUI.Color.white.opacity(0.25))
          .frame(height: 2 * unit)
          .frame(maxHeight: .infinity, alignment: .top)
        Circle()
          .fill(palette.color(BloomColor(.onPrimary)))
          .frame(width: d * 0.375, height: d * 0.375)
          .scaleEffect(selected ? 1 : 0.5)
      }
      .clipShape(Circle())
      .opacity(selected ? 1 : 0)
    }
    .frame(width: d, height: d)
    .animation(.timingCurve(0.25, 0.1, 0.25, 1, duration: 0.2), value: selected)
    .accessibilityHidden(true)
  }
}

// ---- SVGIcon ---------------------------------------------------------------------------------------

/// A view box's numbers (`"0 0 24 24"`); anything that is not four numbers with a positive size is `0 0 24 24`.
func bloomViewBox(_ text: String) -> (x: Double, y: Double, width: Double, height: Double) {
  let parts = text.split(whereSeparator: { $0 == " " || $0 == "," || $0 == "\n" || $0 == "\t" }).compactMap { Double($0) }
  guard parts.count == 4, parts[2] > 0, parts[3] > 0 else { return (0, 0, 24, 24) }
  return (parts[0], parts[1], parts[2], parts[3])
}

/// Path data in a view box, scaled to fit the frame, centred.
private struct SVGIconShape: Shape {
  let segments: [PathSegment]
  let box: (x: Double, y: Double, width: Double, height: Double)

  nonisolated func path(in rect: CGRect) -> Path {
    let s = Swift.min(Double(rect.width) / box.width, Double(rect.height) / box.height)
    let tx = Double(rect.minX) + (Double(rect.width) - box.width * s) / 2 - box.x * s
    let ty = Double(rect.minY) + (Double(rect.height) - box.height * s) / 2 - box.y * s
    func p(_ x: Double, _ y: Double) -> CGPoint { CGPoint(x: tx + x * s, y: ty + y * s) }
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

/// Path segments cut at each move: each outline of a mark on its own, so each is traced along its own length.
func bloomSubpaths(_ segments: [PathSegment]) -> [[PathSegment]] {
  var out: [[PathSegment]] = []
  for segment in segments {
    if case .move = segment { out.append([]) }
    if out.isEmpty { out.append([]) }
    out[out.count - 1].append(segment)
  }
  return out
}

/// Where a traced mark stands: at rest, pulled, refreshing since `at` from a pull of `from`, or done since `at` (seconds).
enum BloomTraceState: Equatable {
  case rest
  case pull(Double)
  case loop(at: Double, from: Double)
  case done(at: Double)
}

/// One frame of a traced mark (the web's `traceFrame`, the same numbers): the mark's and the track's opacity, the dash along the stroke, its
/// move and the halo.
struct BloomTraceFrame: Equatable {
  var mark = 1.0
  var track = 0.0
  var dash: ClosedRange<Double>?
  var drop = 0.0
  var scale = 1.0
  var halo = 0.0
}

enum BloomTrace {
  static let trackAlpha = 0.28, fade = 0.2, dash = 0.16, drop = 0.0, grow = 0.25
  static let leg = 1.0, back = 0.3, draw = 0.45, halo = 0.9, haloFade = 0.4
  static let weight = 1.0 / 18, haloWidth = 1.0 / 22

  private static func unit(_ x: Double) -> Double { Swift.min(1, Swift.max(0, x)) }
  private static func easeInOut(_ x: Double) -> Double { x < 0.5 ? 2 * x * x : 1 - pow(-2 * x + 2, 2) / 2 }
  private static func easeOut(_ x: Double) -> Double { 1 - pow(1 - x, 3) }
  private static func dashAt(_ c: Double) -> ClosedRange<Double>? {
    let a = Swift.max(0, c - dash / 2), b = Swift.min(1, c + dash / 2)
    return b - a > 1e-6 ? a...b : nil
  }

  /// The frame at `now` (seconds) in `state`; `still` under reduced motion.
  static func frame(_ state: BloomTraceState, _ now: Double, still: Bool = false) -> BloomTraceFrame {
    switch state {
    case .rest:
      return BloomTraceFrame()
    case let .pull(progress):
      let p = unit(progress), f = unit(p / fade)
      if still { return BloomTraceFrame(mark: 1 - (1 - trackAlpha) * f) }
      let run = unit((p - fade) / (1 - fade))
      return BloomTraceFrame(mark: 1 - f, track: f, dash: run > 0 ? dashAt(-dash / 2 + run * (1 + dash)) : nil, drop: drop * p, scale: 1 + grow * p)
    case let .loop(at, from):
      if still { return BloomTraceFrame(mark: trackAlpha) }
      let t = Swift.max(0, now - at)
      let p = unit(from) * (1 - easeOut(unit(t / back)))
      let n = Int(t / leg), u = easeInOut(t.truncatingRemainder(dividingBy: leg) / leg)
      let c = n % 2 == 0 ? 1 + dash / 2 - u * (1 + dash) : -dash / 2 + u * (1 + dash)
      return BloomTraceFrame(mark: 0, track: 1, dash: dashAt(c), drop: drop * p, scale: 1 + grow * p)
    case let .done(at):
      let t = Swift.max(0, now - at)
      if still { return BloomTraceFrame(halo: 1 - unit((t - halo) / haloFade)) }
      if t < draw { return BloomTraceFrame(mark: 0, track: 1, dash: 0...easeOut(t / draw)) }
      let pop = unit((t - draw) / 0.12), settle = unit((t - draw - 0.12) / 0.3)
      return BloomTraceFrame(
        mark: pop, track: 1 - pop, dash: pop < 1 ? 0...1 : nil, scale: 1 + 0.08 * pop * (1 - settle),
        halo: 1 - unit((t - draw - halo) / haloFade))
    }
  }

  /// Whether `state`'s frames still change with time.
  static func moving(_ state: BloomTraceState, _ now: Double, still: Bool = false) -> Bool {
    switch state {
    case .loop: return !still
    case let .done(at): return now - at < (still ? 0 : draw) + halo + haloFade
    default: return false
    }
  }
}

/// A mark's stroke from `from` to `to` of its whole length (its subpaths in turn), stroked `width` in the view box, scaled with the mark.
private struct SVGTracedShape: Shape {
  let segments: [PathSegment]
  let box: (x: Double, y: Double, width: Double, height: Double)
  let from: Double
  let to: Double
  let width: Double

  nonisolated func path(in rect: CGRect) -> Path {
    let s = Swift.min(Double(rect.width) / box.width, Double(rect.height) / box.height)
    let style = StrokeStyle(lineWidth: CGFloat(width * s), lineCap: .round, lineJoin: .round)
    return SVGIconShape(segments: segments, box: box).path(in: rect).trimmedPath(from: CGFloat(from), to: CGFloat(to)).strokedPath(style)
  }
}

/// `SVGIcon("M…", "0 0 67.65 74.16")`: a vector mark filled in the foreground, as large as its frame in the box's shape.
///
/// A mark can be a pull to refresh's indicator, as a logo that draws itself in a feed's toolbar (`BloomTrace`, the web's `svg-icon.ts`):
/// `.trace(progress)` pulled (the mark gives way to its light track, a dash runs along `.traceStroke`'s stroke from its start and leaves its end
/// at the threshold, the mark coming down and growing with the pull), `.traceLoop(on)` refreshing (the dash runs back and on along the track;
/// turned off, the stroke is drawn in whole and the mark is back with a halo in `.traceAccent`). Under reduced motion it fades instead.
public struct SVGIcon: View {
  let segments: [PathSegment]
  let box: (x: Double, y: Double, width: Double, height: Double)
  var traced: Double?
  var looping = false
  var stroke: [PathSegment]?
  var strokeWidth: Double?
  var accent: BloomColor?
  @Environment(\.bloomInk) private var ink
  @Environment(\.bloomPalette) private var palette
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @State private var state = BloomTraceState.rest
  @State private var pulled = 0.0

  public init(_ path: String, _ viewBox: String = "0 0 24 24") {
    self.segments = SVGPath.parse(path)
    self.box = bloomViewBox(viewBox)
  }

  /// `.trace(progress)`: pulled, 0 to 1 at the threshold; `nil`, at rest.
  public func trace(_ progress: Double?) -> SVGIcon {
    var icon = self
    icon.traced = progress.map { $0.isFinite ? Swift.min(1, Swift.max(0, $0)) : 1 }
    return icon
  }

  /// `.traceLoop(true)`: refreshing.
  public func traceLoop(_ on: Bool = true) -> SVGIcon {
    var icon = self
    icon.looping = on
    return icon
  }

  /// `.traceStroke("M…", width)`: the stroke the track and the dash follow, in the view box.
  public func traceStroke(_ path: String, _ width: Double? = nil) -> SVGIcon {
    var icon = self
    icon.stroke = SVGPath.parse(path)
    icon.strokeWidth = width
    return icon
  }

  /// `.traceAccent(colour)`: the halo's colour.
  public func traceAccent(_ color: BloomColor) -> SVGIcon {
    var icon = self
    icon.accent = color
    return icon
  }

  private func layers(_ f: BloomTraceFrame, _ color: Color, _ halo: Color) -> some View {
    let line = stroke ?? segments
    let width = strokeWidth ?? box.height * BloomTrace.weight
    return ZStack {
      if f.halo > 0 {
        SVGTracedShape(segments: segments, box: box, from: 0, to: 1, width: box.height * BloomTrace.haloWidth * 2).fill(halo).opacity(f.halo)
      }
      SVGIconShape(segments: segments, box: box).fill(color).opacity(f.mark)
      if f.track > 0 {
        SVGTracedShape(segments: line, box: box, from: 0, to: 1, width: width).fill(color).opacity(f.track * BloomTrace.trackAlpha)
      }
      if let dash = f.dash {
        SVGTracedShape(segments: line, box: box, from: dash.lowerBound, to: dash.upperBound, width: width).fill(color)
      }
    }
    .scaleEffect(f.scale)
  }

  public var body: some View {
    let color = ink.foregroundColor(in: palette)
    let halo = accent.map { palette.color($0) } ?? color
    TimelineView(.animation(paused: !BloomTrace.moving(state, Date.now.timeIntervalSinceReferenceDate, still: reduceMotion))) { context in
      let f = BloomTrace.frame(state, context.date.timeIntervalSinceReferenceDate, still: reduceMotion)
      layers(f, color, halo)
        .visualEffect { content, proxy in content.offset(y: f.drop * proxy.size.height) }
    }
    .aspectRatio(CGFloat(box.width / box.height), contentMode: .fit)
    .accessibilityHidden(true)
    .onChange(of: traced, initial: true) { _, now in
      if let now { pulled = now }
      if case .loop = state { return }
      if let now { state = .pull(now) } else if case .pull = state { state = .rest }
    }
    .onChange(of: looping) { _, now in
      let t = Date.now.timeIntervalSinceReferenceDate
      if now { state = .loop(at: t, from: pulled) } else if case .loop = state {
        state = .done(at: t)
        pulled = 0
      }
    }
  }
}

// ---- RawText ---------------------------------------------------------------------------------------

/// `RawText("Joined", " ", date)`, `RawText(Text(title).bloomWeight(.semibold), " · ", artist)`: Bloom's `Text`.
public typealias RawText = Text

// ---- SettingsValue ---------------------------------------------------------------------------------

/// Its content's width, at least `min` and at most `max` (and never past what it is offered): Compose's `widthIn` on a row that
/// wraps its content.
private struct BloomWidthIn: Layout {
  let min: CGFloat
  let max: CGFloat

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    guard let child = subviews.first else { return .zero }
    let upper = Swift.min(max, proposal.width ?? max)
    let lower = Swift.min(min, upper)
    let size = child.sizeThatFits(ProposedViewSize(width: upper, height: proposal.height))
    return CGSize(width: Swift.min(Swift.max(size.width, lower), upper), height: size.height)
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    subviews.first?.place(at: bounds.origin, anchor: .topLeading, proposal: ProposedViewSize(width: bounds.width, height: bounds.height))
  }
}

/// `SettingsValue(text)`: a settings row's value field.
public struct SettingsValue: View {
  let text: String
  var glyph: Glyph? = nil
  var isMuted = false
  @Environment(\.bloomPalette) private var palette

  public init(_ text: String) {
    self.text = text
  }

  /// `.icon(glyph)`: a 20 glyph before the text, in the secondary text.
  public func icon(_ glyph: Glyph) -> Self { var v = self; v.glyph = glyph; return v }
  /// `.muted()`: a value not set yet, in the secondary text.
  public func muted(_ value: Bool = true) -> Self { var v = self; v.isMuted = value; return v }

  public var body: some View {
    BloomWidthIn(min: 180, max: 202) {
      SwiftUI.HStack(alignment: .center, spacing: 2) {
        if let glyph { Icon(glyph).size(20).bloomForeground(BloomColor(.muted)) }
        Text(text).bloomFont(.body).bloomWeight(.regular).bloomForeground(BloomColor(isMuted ? .muted : .foreground)).lines(1)
          .padding(.leading, 4)
      }
      .padding(.horizontal, 6)
      .frame(height: 32)
    }
    .background(palette.color(BloomColor(.popover)), in: RoundedRectangle(cornerRadius: 10, style: .circular))
  }
}

// ---- InlineMarkdown --------------------------------------------------------------------------------

/// `Text(InlineMarkdown(source))`, `cond ? Text(a) : InlineMarkdown(b)`: the spans of `source` as runs of one `Text` (Markdown.kt's
/// `inlineMarkdownRuns`): strong semibold, a link in the link colour; emphasis, strike and code keep their characters (a run of
/// `Text` carries no italic, strike, background or press yet).
public func InlineMarkdown(_ source: String) -> Text {
  let runs = bloomInlineMarkdownRuns(parseMarkdownInlines(source))
  return runs.isEmpty ? Text("") : Text(runs)
}

/// The runs of `inlines`, strong and linked as the enclosing spans say.
func bloomInlineMarkdownRuns(_ inlines: [MarkdownInline], strong: Bool = false, link: Bool = false) -> [Text] {
  inlines.flatMap { inline -> [Text] in
    switch inline {
    case .plain(let text), .code(let text):
      var run = Text(text)
      if strong { run = run.bloomWeight(.semibold) }
      if link { run = run.bloomForeground(BloomColor(.primaryText)) }
      return [run]
    case .lineBreak:
      return [Text("\n")]
    case .strong(let children):
      return bloomInlineMarkdownRuns(children, strong: true, link: link)
    case .emphasis(let children), .strike(let children):
      return bloomInlineMarkdownRuns(children, strong: strong, link: link)
    case .link(let children, _):
      return bloomInlineMarkdownRuns(children, strong: strong, link: true)
    }
  }
}
#endif
