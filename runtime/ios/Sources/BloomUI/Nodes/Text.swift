// `Text`: Bloom's text, as today's Bloom draws it on iOS (src/typography/Typography.tsx): the
// subtree's font (13 pt Inter by default), its ink (`text` by default), its line height laid
// out as React Native's iOS text does, and `lines` with a tail ellipsis.
#if canImport(SwiftUI)
import SwiftUI
#if canImport(UIKit)
import UIKit
#elseif canImport(AppKit)
import AppKit
#endif

private struct LiveRegionKey: EnvironmentKey {
  static let defaultValue = Tokens.LiveRegion.none
}
extension EnvironmentValues {
  var bloomLiveRegion: Tokens.LiveRegion {
    get { self[LiveRegionKey.self] }
    set { self[LiveRegionKey.self] = newValue }
  }
}

extension Tokens.TextCase {
  func applied(to content: String) -> String {
    switch self {
    case .uppercase: content.uppercased()
    case .lowercase: content.lowercased()
    case .capitalize:
      content.split(separator: " ", omittingEmptySubsequences: false).map { word in
        guard let first = word.first else { return "" }
        return first.uppercased() + word.dropFirst()
      }.joined(separator: " ")
    }
  }
}

/// A press is local to its paragraph. Referencing the action by identity keeps TextRun equatable even when
/// two ranges read alike and do different things. Standalone presses never need a link.
@MainActor final class TextRunAction: Equatable {
  let run: @MainActor () -> Void
  private(set) lazy var target = URL(string: "bloom-text-action:\(UUID().uuidString)")
  init(_ run: @escaping @MainActor () -> Void) { self.run = run }
  nonisolated static func == (lhs: TextRunAction, rhs: TextRunAction) -> Bool { lhs === rhs }
}

/// One run of a `Text`: the characters, ink, spoken label and action kept when composing another text.
public struct TextRun: Sendable, Equatable {
  var content: String
  var ink = BloomInk()
  var spoken: String?
  var action: TextRunAction?
}

/// What a `Text` of runs takes: a string, or a `Text` (styled: `Text("this").weight(.bold)`).
@MainActor public protocol TextRunConvertible {
  var textRuns: [TextRun] { get }
}

extension String: TextRunConvertible {
  public var textRuns: [TextRun] { [TextRun(content: self)] }
}

/// Logical and physical multiline alignments supported by the native SwiftUI text view.
public enum BloomTextAlignment { case start, center, end, left, right }

public struct Text: View, TextRunConvertible {
  var runs: [TextRun]
  /// The ink set on the text itself (`Text(s).foregroundStyle(.muted)`): over the subtree's.
  var own = BloomInk()
  var maxLines: Int? = nil
  var truncation: SwiftUI.Text.TruncationMode = .tail
  var alignment: BloomTextAlignment?
  @Environment(\.multilineTextAlignment) private var inheritedAlignment
  @Environment(\.layoutDirection) private var direction
  var tabularDigits = false
  /// `.selectable()`: the reader can select and copy it.
  var isSelectable = false
  /// `.underline()`, `.italic()`, `.strikethrough()`: over every run.
  var underlined = false
  var italicized = false
  var struck = false
  /// `.link(href)`: an inline link, the primary ink (its `.foreground()` replaces it) underlined; a tap opens `href`.
  var href: String?
  /// `.textShadow("0 1px 3px rgb(0 0 0 / 0.8)")`: the words' own shadow, for legibility over a picture (CSS's `text-shadow`,
  /// Android's TextStyle shadow): the one shadow Bloom draws (ADR 0015 allows a text's, as Android's).
  var textShadow: TextShadowPaint?
  /// Standalone text takes a whole-view press. A child text passes the action and its label down to its runs.
  var press: TextRunAction?
  var doubleTap: (@MainActor ((x: Double, y: Double)) -> Void)?
  var spoken: String?
  /// `.contentTransition(.numeric, value)`: how a change of the text plays inside an animation (`TextRoll`).
  var transition: Tokens.ContentTransition? = nil
  var transitionValue: Double? = nil
  /// `.textBoxTrim(.cap)`: the text's box from its capitals' top to its baseline (`CapTrim`).
  var boxTrim: Tokens.TextBoxTrim? = nil
  @Environment(\.bloomLiveRegion) private var liveRegion
  @Environment(\.bloomInk) private var ink
  @Environment(\.bloomPalette) private var palette
  /// Inside a `Button(…).underline()`: underlined as its own `.underline()` draws it.
  @Environment(\.bloomUnderline) private var inheritedUnderline

  public init(_ content: String) { runs = [TextRun(content: content)] }

  /// A styled child of a single-run Text keeps its inline marks.
  public init(_ content: Text) { runs = content.textRuns }

  public init(verbatim content: String) { runs = [TextRun(content: content)] }

  /// `Text("Read ", Text("this").weight(.semibold), " and ")`: runs drawn as one text, each
  /// with its own ink over the text's (one layout, one line breaker: an attributed string).
  public init(_ first: any TextRunConvertible, _ second: any TextRunConvertible, _ rest: any TextRunConvertible...) {
    runs = ([first, second] + rest).flatMap { $0.textRuns }
  }

  /// `Text(words.map { … })`: a list of runs.
  public init(_ parts: [Text]) { runs = parts.flatMap { $0.textRuns } }

  /// `Text(..runs.map { r in … })` whose parts are not all text (a mention's hover card, a chip): the parts flow in lines as
  /// words do, each in the text's font and ink (a web paragraph's inline boxes).
  public init(_ parts: [AnyView]) {
    runs = []
    inlineViews = parts
  }

  var inlineViews: [AnyView]? = nil

  public var textRuns: [TextRun] {
    runs.map { run in
      var r = run
      r.ink = merged(run.ink, over: own)
      r.action = run.action ?? press
      r.spoken = run.spoken ?? spoken
      return r
    }
  }

  private func merged(_ top: BloomInk, over base: BloomInk) -> BloomInk {
    var m = base
    if let f = top.font { m.font = f; m.pointSize = nil }
    if let size = top.pointSize { m.pointSize = size; m.font = nil }
    if let face = top.face { m.face = face }
    if let leading = top.leading { m.leading = leading }
    if let tracking = top.tracking { m.tracking = tracking }
    if let textCase = top.textCase { m.textCase = textCase }
    if let w = top.weight { m.weight = w }
    if let c = top.foregroundSource { m.foregroundSource = c }
    if let o = top.opacity { m.opacity = o }
    return m
  }

  /// A link's ink: the primary colour, unless the text sets its own.
  private func linked(_ ink: BloomInk) -> BloomInk {
    guard href != nil, own.foregroundSource == nil else { return ink }
    var m = ink
    m.foreground = BloomColor(.primary)
    return m
  }

  private func style(_ ink: BloomInk) -> BloomTextStyle {
    var resolved = ink.font.map { BloomTextStyle.step($0, weight: ink.weight?.number) } ?? .default
    if let size = ink.pointSize { resolved.size = size }
    if let weight = ink.weight { resolved.weight = weight.number }
    if let leading = ink.leading { resolved.lineHeight = leading.resolved(for: resolved.size) }
    if let tracking = ink.tracking { resolved.tracking = tracking.resolved(for: resolved.size) }
    return resolved.inFace(ink.face)
  }

  public var body: some View {
    if let parts = inlineViews {
      let wrapped = BloomWrapLayout(gap: 0, lineGap: 0) {
        ForEach(parts.indices, id: \.self) { parts[$0] }
      }
      .environment(\.bloomInk, merged(own, over: ink))
      .lineLimit(maxLines)
      .modifier(TextPress(action: press?.run, doubleTap: doubleTap))
      if let spoken { wrapped.accessibilityLabel(SwiftUI.Text(verbatim: spoken)) } else { wrapped }
    } else {
      runsBody
    }
  }

  /// SwiftUI breaks and truncates the paragraph as one Text. Only an interactive range needs attributed
  /// characters. The paragraph's own explicit link or press still owns the whole surface.
  private func paragraph(_ whole: BloomInk) -> (SwiftUI.Text, SwiftUI.Text?, [URL: TextRunAction]) {
    var drawn = SwiftUI.Text(verbatim: "")
    var reference: SwiftUI.Text?
    var actions: [URL: TextRunAction] = [:]
    for run in runs {
      let runInk = merged(run.ink, over: whole)
      let s = style(runInk)
      let words = runInk.textCase?.applied(to: run.content) ?? run.content
      let color = runInk.foregroundColor(in: palette)
      func styled(_ span: SwiftUI.Text) -> SwiftUI.Text {
        var text = span
        if let label = run.spoken { text = text.accessibilityLabel(SwiftUI.Text(verbatim: label)) }
        return text
          .font(tabularDigits ? s.font.monospacedDigit() : s.font)
          .tracking(CGFloat(s.tracking))
          .foregroundColor(color)
          .underline(underlined || inheritedUnderline || href != nil)
          .italic(italicized)
          .strikethrough(struck)
      }
      let plain = styled(SwiftUI.Text(verbatim: words))
      if href == nil, press == nil, !words.isEmpty, let action = run.action, let target = action.target {
        var attributed = AttributedString(words)
        attributed.link = target
        attributed.foregroundColor = color
        actions[target] = action
        // Share the prefix and all non-interactive spans. A static paragraph never needs a reference.
        reference = (reference ?? drawn) + plain
        drawn = drawn + styled(SwiftUI.Text(attributed))
      } else {
        if let previous = reference { reference = previous + plain }
        drawn = drawn + plain
      }
    }
    if let spoken { drawn = drawn.accessibilityLabel(SwiftUI.Text(verbatim: spoken)) }
    return (drawn, reference, actions)
  }

  private func typeset(_ drawn: SwiftUI.Text, style: BloomTextStyle) -> some View {
    let leading = style.leading
    return drawn
      .multilineTextAlignment(drawnAlignment)
      .lineSpacing(CGFloat(leading.between))
      .padding(.vertical, CGFloat(leading.around))
      .lineLimit(maxLines)
      .truncationMode(truncation)
      .modifier(CapTrim(capHeight: boxTrim == .cap ? style.capHeight : nil))
  }

  @ViewBuilder private var runsBody: some View {
    let whole = linked(merged(own, over: ink))
    let base = style(whole)
    let (drawn, reference, actions) = paragraph(whole)
    let content = typeset(drawn, style: base)
    let text = SwiftUI.Group {
      if let reference {
        InlineTextLayout(alignment: drawnAlignment) {
          typeset(reference, style: base)
            .hidden().allowsHitTesting(false).accessibilityHidden(true)
          content
        }
      } else {
        content
      }
    }
      .modifier(BloomTextBehaviour(selectable: isSelectable, href: href, actions: actions))
      .modifier(BloomPaintMotion(ink: whole.foregroundColor(in: palette)))
      .modifier(TextShadowModifier(paint: textShadow))
      .modifier(TextRoll(kind: transition, value: transitionValue))
      .modifier(TextPress(action: press?.run, doubleTap: doubleTap))
    if liveRegion == .none {
      text
    } else {
      let content = runs.map { run in
        (run.ink.textCase ?? whole.textCase)?.applied(to: run.content) ?? run.content
      }.joined()
      text.onAppear { announce(content) }.onChange(of: content) { announce($0) }
    }
  }

  private func announce(_ content: String) {
    guard !content.isEmpty else { return }
    #if canImport(UIKit)
    guard UIAccessibility.isVoiceOverRunning else { return }
    let announcement = NSAttributedString(string: content, attributes: [
      .accessibilitySpeechQueueAnnouncement: liveRegion == .polite,
    ])
    UIAccessibility.post(notification: .announcement, argument: announcement)
    #elseif canImport(AppKit)
    guard NSWorkspace.shared.isVoiceOverEnabled, let app = NSApp else { return }
    NSAccessibility.post(element: app, notification: .announcementRequested, userInfo: [
      .announcement: content, .priority: (liveRegion == .polite ? NSAccessibilityPriorityLevel.medium : .high).rawValue,
    ])
    #endif
  }

  private var drawnAlignment: SwiftUI.TextAlignment {
    switch alignment {
    case nil: inheritedAlignment
    case .center: .center
    case .start: .leading
    case .end: .trailing
    case .left: direction == .leftToRight ? .leading : .trailing
    case .right: direction == .leftToRight ? .trailing : .leading
    }
  }

  public func textAlign(_ value: BloomTextAlignment) -> Text { var t = self; t.alignment = value; return t }
  public func monospacedDigit(_ enabled: Bool = true) -> Text { var t = self; t.tabularDigits = enabled; return t }
  /// `.textBoxTrim(.cap)`: CSS's `text-box: trim-both cap alphabetic`, the box of a one-line label (a badge, a pill) from its
  /// capitals' top to its baseline, so the padding round it spaces the glyphs evenly.
  public func textBoxTrim(_ value: Tokens.TextBoxTrim) -> Text { var t = self; t.boxTrim = value; return t }
  /// `.contentTransition(.numeric, price)`: a change of the text, inside an animation (`.animation(.roll, price)`), rolls each
  /// character that changed (SwiftUI's `numericText(value:)`) or the whole text (`.roll`, moved in from below when `value` rose,
  /// from above when it fell), as the web's `content-transition.ts` and Android's rolling text do.
  public func contentTransition(_ kind: Tokens.ContentTransition, _ value: Double? = nil) -> Text {
    var t = self
    t.transition = kind
    t.transitionValue = value
    return t
  }
  public func contentTransition(_ kind: Tokens.ContentTransition, _ value: Int) -> Text { contentTransition(kind, Double(value)) }

  /// `.selectable()`: `textSelection(.enabled)`.
  public func selectable(_ enabled: Bool = true) -> Text { var t = self; t.isSelectable = enabled; return t }
  public func underline(_ enabled: Bool = true) -> Text { var t = self; t.underlined = enabled; return t }
  public func italic(_ enabled: Bool = true) -> Text { var t = self; t.italicized = enabled; return t }
  public func strikethrough(_ enabled: Bool = true) -> Text { var t = self; t.struck = enabled; return t }
  /// `.link(href)`: Bloom's inline link (Views.kt's `Text(link:)`), opened with the platform's opener and announced as a link.
  public func link(_ address: String?) -> Text { var t = self; t.href = address; return t }

  /// `.lines(2)`: at most two lines, the rest an ellipsis (`numberOfLines`).
  public func lines(_ n: Int) -> Text { var t = self; t.maxLines = n > 0 ? n : nil; return t }

  /// `.truncation(.middle)`.
  public func truncation(_ mode: Tokens.Truncation) -> Text {
    var t = self
    t.truncation = switch mode {
    case .head: .head
    case .middle: .middle
    default: .tail
    }
    return t
  }

  // A text's ink set on the text itself stays a `Text`, so it can be a run of another
  // (`Text("a", Text("b").foregroundStyle(.primary))`): the same as the subtree's ink otherwise.

  public func bloomLabel(_ label: String) -> Text { var t = self; t.spoken = label; return t }

  public func bloomForeground(_ color: BloomColor) -> Text { var t = self; t.own.foreground = color; return t }

  /// A computed role must keep a text run a Text, just like a literal colour.
  /// View's environment modifier would erase it before Text(runs) combines the line.
  @_disfavoredOverload public func bloomForeground(_ role: Tokens.ColorRole) -> Text {
    bloomForeground(BloomColor(stringLiteral: role.rawValue))
  }

  public func bloomWeight(_ weight: Tokens.Weight) -> Text { var t = self; t.own.weight = weight; return t }

  public func textCase(_ value: Tokens.TextCase) -> Text { var t = self; t.own.textCase = value; return t }

  public func bloomTracking(_ token: Tokens.Tracking) -> Text { bloomTracking(.em(token.value)) }

  public func bloomTracking(_ points: Double) -> Text { bloomTracking(.points(points)) }
  public func bloomTracking(_ amount: BloomTracking) -> Text { var t = self; t.own.tracking = amount; return t }

  public func bloomFont(_ font: Tokens.Font) -> Text {
    var t = self
    if font.isFace { t.own.face = font } else { t.own.font = font; t.own.pointSize = nil }
    return t
  }

  public func bloomFont(_ points: Double) -> Text { var t = self; t.own.font = nil; t.own.pointSize = points; return t }

  public func bloomLeading(_ token: Tokens.Leading) -> Text { var t = self; t.own.leading = .multiple(token.value); return t }

  public func bloomLeading(_ points: Double) -> Text { var t = self; t.own.leading = .points(points); return t }
}

/// `.textBoxTrim(.cap)`: the text laid out at its own height and placed so its first baseline is the face's cap height below the
/// box's top, the box ending at its last baseline (CSS's `text-box: trim-both cap alphabetic`). The line's leading and the face's
/// ascent above the capitals and descent below the baseline are outside the box: a descender draws over the padding, as on the
/// web. No cap height (a face that is not loaded): the text's own box.
private struct CapTrim: ViewModifier {
  let capHeight: Double?

  @ViewBuilder func body(content: Content) -> some View {
    if let capHeight, capHeight > 0 {
      CapTrimLayout(capHeight: CGFloat(capHeight)) { content }
    } else {
      content
    }
  }
}

private struct CapTrimLayout: Layout {
  let capHeight: CGFloat

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    guard let text = subviews.first else { return .zero }
    let d = text.dimensions(in: ProposedViewSize(width: proposal.width, height: nil))
    return CGSize(width: d.width, height: max(0, d[.lastTextBaseline] - d[.firstTextBaseline] + capHeight))
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    guard let text = subviews.first else { return }
    let own = ProposedViewSize(width: bounds.width, height: nil)
    let d = text.dimensions(in: own)
    text.place(at: CGPoint(x: bounds.minX, y: bounds.minY + capHeight - d[.firstTextBaseline]), anchor: .topLeading, proposal: own)
  }
}

/// A link can change SwiftUI's reported width (including the clipped word) and leave
/// an extra line gap after truncation. Measure the same paragraph without link attributes.
/// Only the linked text is placed, so native link targets and labels stay with their glyphs.
private struct InlineTextLayout: Layout {
  let alignment: SwiftUI.TextAlignment

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    subviews[0].sizeThatFits(proposal)
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    let linked = subviews[1]
    var fitting = proposal
    if linked.sizeThatFits(proposal).width > bounds.width { fitting.width = bounds.width }
    let anchor: UnitPoint = switch alignment {
    case .leading: .topLeading
    case .center: .top
    case .trailing: .topTrailing
    }
    let origin = CGPoint(x: bounds.minX + anchor.x * bounds.width, y: bounds.minY)
    linked.place(at: origin, anchor: anchor, proposal: fitting)
  }
}

/// A text's `.selectable()` and `.link(href)`.
private struct BloomTextBehaviour: ViewModifier {
  let selectable: Bool
  let href: String?
  let actions: [URL: TextRunAction]
  @Environment(\.openURL) private var openURL

  @ViewBuilder func body(content: Content) -> some View {
    let selected = Group {
      if selectable { content.textSelection(.enabled) } else { content }
    }
    if let href, let url = URL(string: href) {
      selected
        .onTapGesture { openURL(url) }
        .accessibilityAddTraits(.isLink)
    } else if !actions.isEmpty {
      // Match only links drawn by this Text. Neither unknown nor expired tokens go to the system opener.
      selected.environment(\.openURL, OpenURLAction { [actions] url in
        guard let action = actions[url] else { return .discarded }
        action.run()
        return .handled
      })
    } else {
      selected
    }
  }
}
// ---- text shadow ----------------------------------------------------------------------------

/// A CSS `text-shadow` (`"0 1px 3px rgb(0 0 0 / 0.8)"`, `"0 1px 2px rgba(0,0,0,.6)"`): its offset, blur and colour in points.
public struct TextShadowPaint: Sendable, Equatable {
  public let x: Double
  public let y: Double
  public let blur: Double
  public let color: BloomColor

  /// Nil for text that is not a shadow (`none`, no lengths).
  public init?(css: String) {
    let text = css.trimmingCharacters(in: .whitespaces)
    guard !text.isEmpty, text != "none" else { return nil }
    // The colour: an rgb()/rgba() call or a hex, wherever it is; the lengths are what is left.
    let chars = Array(text)
    var colorText = ""
    var restChars = chars
    if let start = chars.indices.first(where: { chars[$0] == "#" || (chars[$0] == "r" && $0 + 2 < chars.count && chars[$0 + 1] == "g" && chars[$0 + 2] == "b") }) {
      let end: Int
      if chars[start] == "#" {
        end = chars[start...].firstIndex(of: " ") ?? chars.count
      } else {
        end = (chars[start...].firstIndex(of: ")") ?? chars.count - 1) + 1
      }
      colorText = String(chars[start..<min(end, chars.count)])
      restChars.removeSubrange(start..<min(end, chars.count))
    }
    let rest = String(restChars)
    let lengths = rest.split(whereSeparator: { $0 == " " || $0 == "," }).compactMap { part -> Double? in
      Double(part.replacingOccurrences(of: "px", with: ""))
    }
    guard lengths.count >= 2 else { return nil }
    x = lengths[0]
    y = lengths[1]
    blur = lengths.count > 2 ? lengths[2] : 0
    color = TextShadowPaint.color(colorText) ?? BloomColor(red: 0, green: 0, blue: 0, opacity: 0.5)
  }

  /// `rgb(0 0 0 / 0.8)`, `rgba(0, 0, 0, 0.6)`, `#0008`.
  static func color(_ text: String) -> BloomColor? {
    if text.hasPrefix("#") { return BloomColor(hex: text) }
    let chars = Array(text)
    guard let open = chars.firstIndex(of: "("), let close = chars.lastIndex(of: ")"), open < close else { return nil }
    let body = String(chars[(open + 1)..<close]).replacingOccurrences(of: "/", with: " ")
    let parts = body.split(whereSeparator: { $0 == " " || $0 == "," }).compactMap { Double($0) }
    guard parts.count >= 3 else { return nil }
    return BloomColor(red: parts[0] / 255, green: parts[1] / 255, blue: parts[2] / 255, opacity: parts.count > 3 ? parts[3] : 1)
  }
}

struct TextShadowModifier: ViewModifier {
  let paint: TextShadowPaint?
  @Environment(\.bloomPalette) private var palette
  @ViewBuilder func body(content: Content) -> some View {
    if let paint {
      // CSS's blur is twice SwiftUI's radius.
      let textShadow = content
      textShadow.shadow(color: palette.color(paint.color), radius: paint.blur / 2, x: paint.x, y: paint.y)
    } else {
      content
    }
  }
}

extension Text {
  /// `.textShadow("0 1px 3px rgb(0 0 0 / 0.8)")`: a CSS text shadow under the words.
  public func textShadow(_ css: String) -> Text { var t = self; t.textShadow = TextShadowPaint(css: css); return t }
}
struct TextPress: ViewModifier {
  let action: (@MainActor () -> Void)?
  let doubleTap: (@MainActor ((x: Double, y: Double)) -> Void)?
  @ViewBuilder func body(content: Content) -> some View {
    // Text owns its press to support inline links. Use the same exclusive
    // recognizer as other views when the whole label also takes a double tap.
    if let doubleTap, let action {
      content.bloomOnPress(action).bloomOnDoubleTap(doubleTap)
    } else if let doubleTap {
      content.bloomOnDoubleTap(doubleTap)
    } else if let action {
      content.contentShape(Rectangle()).onTapGesture { action() }.accessibilityAddTraits(.isButton)
    } else {
      content
    }
  }
}

extension Text {
  /// `.onPress { … }`: the text, pressable.
  public func bloomOnPress(_ action: @escaping @MainActor () -> Void) -> Text { var t = self; t.press = TextRunAction(action); return t }

  public func bloomOnDoubleTap(_ action: @escaping @MainActor () -> Void) -> Text {
    bloomOnDoubleTap { _ in action() }
  }

  public func bloomOnDoubleTap(_ action: @escaping @MainActor ((x: Double, y: Double)) -> Void) -> Text {
    var t = self; t.doubleTap = action; return t
  }
}
#endif

#if canImport(SwiftUI)
/// A `Text`'s `.contentTransition`: SwiftUI's numeric text for `.numeric`; for `.roll` the whole text moved in from below when the
/// value rose (from above when it fell, the old text leaving the other way), read against the value the text last showed.
struct TextRoll: ViewModifier {
  let kind: Tokens.ContentTransition?
  let value: Double?
  @State private var shown: Double? = nil

  func body(content: Content) -> some View {
    switch kind {
    case nil:
      content
    case .numeric:
      content.contentTransition(value.map { .numericText(value: $0) } ?? .numericText())
    case .roll:
      let up = (value ?? 0) >= (shown ?? value ?? 0)
      // The old text leaves the way the new one comes from: one view per value, moved in and out of a clipped cell.
      ZStack {
        content
          .id(value)
          .transition(.asymmetric(
            insertion: .move(edge: up ? .bottom : .top).combined(with: .opacity),
            removal: .move(edge: up ? .top : .bottom).combined(with: .opacity)))
      }
      .clipped()
      .onChange(of: value, initial: true) { _, next in shown = next }
    }
  }
}
#endif
