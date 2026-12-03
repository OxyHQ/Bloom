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

/// One run of a `Text`: its characters and the ink it sets over the text's own.
public struct TextRun: Sendable, Equatable {
  var content: String
  var ink = BloomInk()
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
  @Environment(\.bloomLiveRegion) private var liveRegion
  @Environment(\.bloomInk) private var ink
  @Environment(\.bloomPalette) private var palette

  public init(_ content: String) { runs = [TextRun(content: content)] }

  public init(verbatim content: String) { runs = [TextRun(content: content)] }

  /// `Text("Read ", Text("this").weight(.semibold), " and ")`: runs drawn as one text, each
  /// with its own ink over the text's (one layout, one line breaker: an attributed string).
  public init(_ first: any TextRunConvertible, _ second: any TextRunConvertible, _ rest: any TextRunConvertible...) {
    runs = ([first, second] + rest).flatMap { $0.textRuns }
  }

  /// `Text(words.map { … })`: a list of runs.
  public init(_ parts: [Text]) { runs = parts.flatMap { $0.textRuns } }

  public var textRuns: [TextRun] {
    runs.map { run in
      var r = run
      r.ink = merged(run.ink, over: own)
      return r
    }
  }

  private func merged(_ top: BloomInk, over base: BloomInk) -> BloomInk {
    var m = base
    if let f = top.font { m.font = f; m.pointSize = nil }
    if let size = top.pointSize { m.pointSize = size; m.font = nil }
    if let leading = top.leading { m.leading = leading }
    if let tracking = top.tracking { m.tracking = tracking }
    if let textCase = top.textCase { m.textCase = textCase }
    if let w = top.weight { m.weight = w }
    if let c = top.foregroundSource { m.foregroundSource = c }
    if let o = top.opacity { m.opacity = o }
    return m
  }

  private func style(_ ink: BloomInk) -> BloomTextStyle {
    var resolved = ink.font.map { BloomTextStyle.step($0, weight: ink.weight?.number) } ?? .default
    if let size = ink.pointSize { resolved.size = size }
    if let weight = ink.weight { resolved.weight = weight.number }
    if let leading = ink.leading { resolved.lineHeight = leading.resolved(for: resolved.size) }
    if let tracking = ink.tracking { resolved.tracking = tracking.resolved(for: resolved.size) }
    return resolved
  }

  public var body: some View {
    let whole = merged(own, over: ink)
    let base = style(whole)
    let leading = base.leading
    let drawn: SwiftUI.Text = runs.reduce(SwiftUI.Text(verbatim: "")) { text, run in
      let runInk = merged(run.ink, over: whole)
      let s = style(runInk)
      return text + SwiftUI.Text(verbatim: runInk.textCase?.applied(to: run.content) ?? run.content)
        .font(tabularDigits ? s.font.monospacedDigit() : s.font)
        .tracking(CGFloat(s.tracking))
        .foregroundColor(runInk.foregroundColor(in: palette))
    }
    let text = drawn
      .multilineTextAlignment(drawnAlignment)
      .lineSpacing(CGFloat(leading.between))
      .padding(.vertical, CGFloat(leading.around))
      .lineLimit(maxLines)
      .truncationMode(truncation)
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

  public func bloomForeground(_ color: BloomColor) -> Text { var t = self; t.own.foreground = color; return t }

  public func bloomWeight(_ weight: Tokens.Weight) -> Text { var t = self; t.own.weight = weight; return t }

  public func textCase(_ value: Tokens.TextCase) -> Text { var t = self; t.own.textCase = value; return t }

  public func bloomTracking(_ token: Tokens.Tracking) -> Text { bloomTracking(.em(token.value)) }

  public func bloomTracking(_ amount: BloomTracking) -> Text { var t = self; t.own.tracking = amount; return t }

  public func bloomFont(_ font: Tokens.Font) -> Text { var t = self; t.own.font = font; t.own.pointSize = nil; return t }

  public func bloomFont(_ points: Double) -> Text { var t = self; t.own.font = nil; t.own.pointSize = points; return t }

  public func bloomLeading(_ token: Tokens.Leading) -> Text { var t = self; t.own.leading = .multiple(token.value); return t }

  public func bloomLeading(_ points: Double) -> Text { var t = self; t.own.leading = .points(points); return t }
}
#endif
