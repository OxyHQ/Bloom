// The AI chat's turns (`src/ai-chat/AiChatMessages.tsx`, Kotlin's AiChatMessages.kt): what the person wrote on the surface one step
// above the page, the agent's reply as plain blocks, and the lines they are made of. Then the chat's `TypingBubble` (someone is
// typing, Chat.kt) and `ImageMessage` (the photos of a message, MessageMedia.kt: one photo fitted into 260 by 320, or the packed grid
// of an album, the geometry `message-media/shared.ts`'s).
#if canImport(SwiftUI)
import SwiftUI
import Bloom

// MARK: - The turns' reveal

/// The slots of a turn's blocks: each line takes the next as it first appears and rises 180 ms after the one before it. A turn that
/// is not animated mounts settled.
final class BloomRevealSlots: @unchecked Sendable {
  let animate: Bool
  private var next = 0
  init(animate: Bool) { self.animate = animate }
  func take() -> Int {
    defer { next += 1 }
    return next
  }
}

private struct BloomRevealKey: EnvironmentKey {
  static let defaultValue: BloomRevealSlots? = nil
}

extension EnvironmentValues {
  var bloomChatReveal: BloomRevealSlots? {
    get { self[BloomRevealKey.self] }
    set { self[BloomRevealKey.self] = newValue }
  }
}

enum BloomChatTurn {
  /// `.cardRadius` of the family (`rounded-2xl`): the question's corner.
  static let cardRadius: CGFloat = 16
  /// Each block starts this long after the one before (`STAGGER_MS`).
  static let stagger = 0.18
  /// `MESSAGE_VARIANTS`' fade: 400 ms, `easeOut`.
  static let fade = Animation.timingCurve(0, 0, 0.58, 1, duration: 0.4)
  /// `LINE_VARIANTS`' rise: 500 ms, `cubic-bezier(0.25, 0.1, 0.25, 1)`, 6 pt.
  static func rise(slot: Int) -> Animation { .timingCurve(0.25, 0.1, 0.25, 1, duration: 0.5).delay(Double(slot) * stagger) }
  static let riseDistance: CGFloat = 6
  /// The question's fill: the surface behind it mixed toward the text, 10 % in the dark scheme, 7 % in the light (`surfaceFillOn`).
  static func questionFill(_ palette: BloomPalette) -> BloomRGBA {
    palette.rgba(.surface).mixed(with: palette.rgba(.foreground), palette.scheme == .dark ? 0.1 : 0.07)
  }
}

/// A container fading in over 400 ms (the turn's own opacity).
private struct BloomRevealFade: ViewModifier {
  let animate: Bool
  @State private var shown = false
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  func body(content: Content) -> some View {
    let moving = animate && !reduceMotion
    content
      .opacity(moving && !shown ? 0 : 1)
      .onAppear {
        guard moving, !shown else { return }
        withAnimation(BloomChatTurn.fade) { shown = true }
      }
  }
}

/// One block of a turn rising 6 pt into place from its slot's delay, over 500 ms.
private struct BloomRevealLine: ViewModifier {
  @Environment(\.bloomChatReveal) private var reveal
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @State private var shown = false
  @State private var slot: Int?

  func body(content: Content) -> some View {
    let moving = (reveal?.animate ?? false) && !reduceMotion
    content
      .opacity(moving && !shown ? 0 : 1)
      .offset(y: moving && !shown ? BloomChatTurn.riseDistance : 0)
      .onAppear {
        guard moving, !shown else { return }
        let taken = slot ?? reveal?.take() ?? 0
        slot = taken
        withAnimation(BloomChatTurn.rise(slot: taken)) { shown = true }
      }
  }
}

// MARK: - AiChatMessageLine

/// `AiChatMessageLine("…")`, `AiChatMessageLine(view)`: a paragraph of the turn (body text, selectable; `.tint(.secondary)` is the
/// interface talking, a status or a step, in the muted colour), or any view as a block of it. It takes the turn's width.
public struct AiChatMessageLine<Content: View>: View {
  let text: String?
  let content: Content?
  var tone: Tokens.AiChatLineTone = .primary
  var isSelectable = true

  public init(_ content: Content) {
    text = nil
    self.content = content
  }

  public var body: some View {
    SwiftUI.VStack(alignment: .leading, spacing: 0) {
      if let text {
        let paragraph = Text(text)
          .bloomFont(.body)
          .bloomWeight(.regular)
          .bloomForeground(tone == .secondary ? BloomColor(.muted) : BloomColor(.foreground))
        if isSelectable { paragraph.textSelection(.enabled) } else { paragraph }
      }
      if let content { content }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .modifier(BloomRevealLine())
  }

  public func tint(_ tone: Tokens.AiChatLineTone) -> Self { var l = self; l.tone = tone; return l }
  public func selectable(_ value: Bool = true) -> Self { var l = self; l.isSelectable = value; return l }
}

extension AiChatMessageLine where Content == EmptyView {
  public init(_ text: String) {
    self.text = text
    content = nil
  }
}

// MARK: - AiChatUserMessage, AiChatAssistantMessage

/// `AiChatUserMessage`'s options: whether the turn reveals itself, and the buttons under it.
public struct AiChatUserMessageOptions: BloomOptions {
  public var animate = true
  public var actions: AnyView?
  public init() {}
}

/// `AiChatAssistantMessage`'s options: whether the reply reveals itself, and the row under it (the app's like, dislike and copy).
public struct AiChatAssistantMessageOptions: BloomOptions {
  public var animate = true
  public var feedback: AnyView?
  public init() {}
}

/// At most `fraction` of the width offered plus `extra` (and never more than offered): the question hugs its text up to half the column.
struct BloomWidthFractionLayout: Layout {
  let fraction: CGFloat
  let extra: CGFloat

  static func cap(_ width: CGFloat?, fraction: CGFloat, extra: CGFloat) -> CGFloat? {
    guard let width, width.isFinite else { return nil }
    return min(width, max(0, width * fraction + extra))
  }

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    guard let child = subviews.first else { return .zero }
    let cap = Self.cap(proposal.width, fraction: fraction, extra: extra)
    var size = child.sizeThatFits(ProposedViewSize(width: cap, height: proposal.height))
    if let cap { size.width = min(size.width, cap) }
    return size
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    for child in subviews {
      child.place(at: bounds.origin, anchor: .topLeading, proposal: ProposedViewSize(width: bounds.width, height: bounds.height))
    }
  }
}

/// `AiChatUserMessage(AiChatMessageLine("…"))`: what the person wrote, on the surface one step above the page, 16 round with a hairline
/// of the border, 12 by 11 inside. It sits at the end with a 6 pt bleed past the column and takes half the column plus the bleed at
/// most. `actions` are the buttons under it, 8 below and at the end, 6 apart. Animated, the turn fades in over 400 ms while its lines
/// rise 180 ms apart.
public struct AiChatUserMessage<Content: View>: View {
  let content: Content
  let options: AiChatUserMessageOptions
  @Environment(\.bloomPalette) private var palette
  @Environment(\.displayScale) private var displayScale

  public init(_ content: Content, _ options: AiChatUserMessageOptions = AiChatUserMessageOptions()) {
    self.content = content
    self.options = options
  }

  public var body: some View {
    let shape = RoundedRectangle(cornerRadius: BloomChatTurn.cardRadius, style: .continuous)
    SwiftUI.VStack(alignment: .trailing, spacing: 0) {
      // Half the column and a little over: the bleed is the 6 the bubble reaches past the column's end.
      BloomWidthFractionLayout(fraction: 0.5, extra: 6) {
        SwiftUI.VStack(alignment: .leading, spacing: 0) { content }
          .environment(\.bloomChatReveal, BloomRevealSlots(animate: options.animate))
          .padding(.horizontal, 12)
          .padding(.vertical, 11)
          .background(shape.fill(BloomChatTurn.questionFill(palette).color))
          .overlay(shape.strokeBorder(palette.color(BloomColor(.border)), lineWidth: 1 / max(1, displayScale)))
      }
      .modifier(BloomRevealFade(animate: options.animate))
      .padding(.trailing, -6)
      if let actions = options.actions {
        SwiftUI.HStack(alignment: .center, spacing: 6) { actions }
          .padding(.top, 8)
          .modifier(BloomRevealFade(animate: options.animate))
      }
    }
    .frame(maxWidth: .infinity, alignment: .trailing)
  }
}

/// `AiChatAssistantMessage(AiChatMessageLine("…"))`: the agent's reply, the full width, its blocks 8 apart, in the page's own text (no
/// surface). `feedback` is the row under it, at the start, rising as the last block. Animated, the reply fades in over 400 ms while its
/// blocks rise 180 ms apart.
public struct AiChatAssistantMessage<Content: View>: View {
  let content: Content
  let options: AiChatAssistantMessageOptions

  public init(_ content: Content, _ options: AiChatAssistantMessageOptions = AiChatAssistantMessageOptions()) {
    self.content = content
    self.options = options
  }

  public var body: some View {
    SwiftUI.VStack(alignment: .leading, spacing: 8) {
      content
      if let feedback = options.feedback {
        feedback
          .frame(maxWidth: .infinity, alignment: .leading)
          .modifier(BloomRevealLine())
      }
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .environment(\.bloomChatReveal, BloomRevealSlots(animate: options.animate))
    .modifier(BloomRevealFade(animate: options.animate))
  }
}

// MARK: - TypingBubble

/// `TypingBubble()`: someone is typing, three 8 pt dots in the muted colour rising one after the other (each from 35 % to full and
/// back over 600 ms, 150 ms after the one before, a 1.2 s loop), in a 14-padded bubble of the muted fill, its tail corner 4. Announced
/// as its label ("Typing"). Reduce Motion holds the dots still.
public struct TypingBubble: View {
  var label = "Typing"
  @Environment(\.bloomPalette) private var palette
  @Environment(\.accessibilityReduceMotion) private var reduceMotion

  public init() {}

  /// A dot's opacity `t` seconds into the loop (`dot` 0, 1 or 2).
  static func level(dot: Int, at t: Double) -> Double {
    let local = t.truncatingRemainder(dividingBy: 1.2) - Double(dot) * 0.15
    if local <= 0 || local >= 0.6 { return 0.35 }
    return local < 0.3 ? 0.35 + 0.65 * local / 0.3 : 1 - 0.65 * (local - 0.3) / 0.3
  }

  public var body: some View {
    let shape = UnevenRoundedRectangle(topLeadingRadius: 18, bottomLeadingRadius: 4, bottomTrailingRadius: 18, topTrailingRadius: 18,
                                       style: .continuous)
    let dot = palette.color(BloomColor(.muted))
    Group {
      if reduceMotion {
        dots(dot, levels: [0.35, 0.35, 0.35])
      } else {
        TimelineView(.animation(minimumInterval: 1.0 / 30)) { timeline in
          let t = timeline.date.timeIntervalSinceReferenceDate
          dots(dot, levels: (0..<3).map { Self.level(dot: $0, at: t) })
        }
      }
    }
    .padding(14)
    .background(shape.fill(palette.color(BloomColor(.mutedFill))))
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(label)
  }

  private func dots(_ color: SwiftUI.Color, levels: [Double]) -> some View {
    SwiftUI.HStack(alignment: .center, spacing: 4) {
      ForEach(0..<3, id: \.self) { i in
        Circle().fill(color).frame(width: 8, height: 8).opacity(levels[i])
      }
    }
  }

  /// Its announcement.
  public func bloomLabel(_ text: String) -> Self { var b = self; b.label = text; return b }
}

// MARK: - ImageMessage

private struct BloomChatMediaRadiusKey: EnvironmentKey {
  static let defaultValue: CGFloat? = nil
}

extension EnvironmentValues {
  /// The corner an `ImageMessage` draws, set by the bubble it is in: its own radius less its padding (concentric), 0 where the bubble
  /// clips; none on its own (16).
  public var bloomChatMediaRadius: CGFloat? {
    get { self[BloomChatMediaRadiusKey.self] }
    set { self[BloomChatMediaRadiusKey.self] = newValue }
  }
}

/// `message-media/shared.ts`: `MESSAGE_MEDIA_WIDTH`, `MESSAGE_MEDIA_RADIUS`, `ALBUM_GAP`, `MAX_ALBUM_TILES`, `FRAME_RATIO`, and the
/// geometry (`fitMedia`, `albumRows`, `albumLayout`), in points for its pixels.
enum BloomMessageMedia {
  static let width = 260
  static let radius = 16
  static let gap = 2
  static let maxTiles = 10
  static let singleAspect = 1.4
  static let singleMaxHeight = 320
  static let frameRatio: [Int: Double] = [1: 0.5, 2: 0.75, 3: 0.94]

  /// A photo scaled into `maxWidth` by `maxHeight` keeping `aspectRatio` (width over height), both whole (`fitMedia`).
  static func fit(aspectRatio: Double, maxWidth: Int, maxHeight: Int) -> (width: Int, height: Int) {
    let ratio = aspectRatio.isFinite && aspectRatio > 0 ? aspectRatio : 1
    var width = maxWidth
    var height = Int((Double(width) / ratio).rounded())
    if height > maxHeight {
      height = maxHeight
      width = Int((Double(height) * ratio).rounded())
    }
    return (max(1, width), max(1, height))
  }

  /// `count` tiles in rows: one row to 2, two to 6, three beyond, the extra tiles in the last rows (`albumRows`).
  static func rows(_ count: Int) -> [Int] {
    if count <= 1 { return count == 1 ? [1] : [] }
    let rows = count <= 2 ? 1 : (count <= 6 ? 2 : 3)
    let base = count / rows
    let remainder = count - base * rows
    return (0..<rows).map { base + ($0 >= rows - remainder ? 1 : 0) }
  }

  struct Cell: Sendable, Equatable {
    let index: Int, left: Int, top: Int, width: Int, height: Int
    let topLeft: Int, topRight: Int, bottomLeft: Int, bottomRight: Int
  }

  struct Album: Sendable, Equatable {
    let cells: [Cell]
    let width: Int, height: Int
    let rows: [Int]
    let overflow: Int
  }

  /// `total` split into `parts` whole numbers that add up to it.
  private static func split(_ total: Int, _ parts: Int) -> [Int] {
    let base = total / parts
    let remainder = total - base * parts
    return (0..<parts).map { base + ($0 < remainder ? 1 : 0) }
  }

  /// The album's cells as rectangles that add up to the frame exactly; only the group's four outer corners are round (`albumLayout`).
  static func album(_ count: Int, width: Int, gap: Int = gap, radius: Int = radius, maxTiles: Int = maxTiles) -> Album {
    let visible = min(max(0, count), max(1, maxTiles))
    let overflow = max(0, count - visible)
    let rows = rows(visible)
    if rows.isEmpty { return Album(cells: [], width: width, height: 0, rows: rows, overflow: overflow) }
    let height = Int((Double(width) * (frameRatio[rows.count] ?? 1)).rounded())
    let rowHeights = split(height - gap * (rows.count - 1), rows.count)
    var cells: [Cell] = []
    var index = 0
    var top = 0
    for (row, columns) in rows.enumerated() {
      let widths = split(width - gap * (columns - 1), columns)
      var left = 0
      for column in 0..<columns {
        cells.append(Cell(
          index: index, left: left, top: top, width: widths[column], height: rowHeights[row],
          topLeft: row == 0 && column == 0 ? radius : 0,
          topRight: row == 0 && column == columns - 1 ? radius : 0,
          bottomLeft: row == rows.count - 1 && column == 0 ? radius : 0,
          bottomRight: row == rows.count - 1 && column == columns - 1 ? radius : 0))
        left += widths[column] + gap
        index += 1
      }
      top += rowHeights[row] + gap
    }
    return Album(cells: cells, width: width, height: height, rows: rows, overflow: overflow)
  }
}

/// Sizes and places a message's photos from the width it is given (one layout pass, no reader per message).
private struct BloomImageMessageLayout: Layout {
  let count: Int
  let aspectRatio: Double
  let radius: Int

  func room(_ proposal: ProposedViewSize) -> Int {
    let offered = proposal.width.flatMap { $0.isFinite ? $0 : nil } ?? CGFloat(BloomMessageMedia.width)
    return max(1, Int(min(CGFloat(BloomMessageMedia.width), offered)))
  }

  func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
    if count == 1 {
      let fit = BloomMessageMedia.fit(aspectRatio: aspectRatio, maxWidth: room(proposal), maxHeight: BloomMessageMedia.singleMaxHeight)
      return CGSize(width: fit.width, height: fit.height)
    }
    let album = BloomMessageMedia.album(count, width: room(proposal), radius: radius)
    return CGSize(width: album.width, height: album.height)
  }

  func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
    if count == 1 {
      subviews.first?.place(at: bounds.origin, anchor: .topLeading, proposal: ProposedViewSize(bounds.size))
      return
    }
    let album = BloomMessageMedia.album(count, width: Int(bounds.width.rounded()), radius: radius)
    for (i, child) in subviews.enumerated() where i < album.cells.count {
      let cell = album.cells[i]
      child.place(at: CGPoint(x: bounds.minX + CGFloat(cell.left), y: bounds.minY + CGFloat(cell.top)), anchor: .topLeading,
                  proposal: ProposedViewSize(width: CGFloat(cell.width), height: CGFloat(cell.height)))
    }
  }
}

/// `ImageMessage(url)`, `ImageMessage(urls)`, `ImageMessage(url, 0.75)`: the photos of a message. One source is a photo of its aspect
/// ratio (width over height; 1.4 when the picture's own is not known) fitted into 260 by 320; two or more are an album 260 wide at most,
/// ten cells and a "+N" on the last when there are more. A source is whatever `Image` takes. The corners are the bubble's
/// (`bloomChatMediaRadius`), on its own 16; `.placeholderTint` is the cells' fill while they load (the muted fill).
public struct ImageMessage: View {
  let sources: [String]
  let aspectRatio: Double
  var placeholder: BloomColor = BloomColor(.mutedFill)
  var alt: String?
  @Environment(\.bloomChatMediaRadius) private var mediaRadius
  @Environment(\.bloomPalette) private var palette

  public init(_ sources: [String], _ aspectRatio: Double = 1.4) {
    self.sources = sources
    self.aspectRatio = aspectRatio
  }

  public init(_ source: String, _ aspectRatio: Double = 1.4) {
    self.init([source], aspectRatio)
  }

  public var body: some View {
    let radius = Int(mediaRadius ?? CGFloat(BloomMessageMedia.radius))
    let fill = palette.color(placeholder)
    if sources.isEmpty {
      EmptyView()
    } else if sources.count == 1 {
      BloomImageMessageLayout(count: 1, aspectRatio: aspectRatio, radius: radius) {
        photo(sources[0], fill: fill)
          .clipShape(RoundedRectangle(cornerRadius: CGFloat(radius), style: .continuous))
      }
      .accessibilityElement(children: .ignore)
      .accessibilityLabel(alt ?? String.common(.photo))
      .accessibilityAddTraits(.isImage)
    } else {
      let album = BloomMessageMedia.album(sources.count, width: BloomMessageMedia.width, radius: radius)
      BloomImageMessageLayout(count: sources.count, aspectRatio: aspectRatio, radius: radius) {
        ForEach(album.cells, id: \.index) { cell in
          let last = cell.index == album.cells.count - 1
          photo(sources[cell.index], fill: fill)
            .overlay {
              if last && album.overflow > 0 {
                ZStackFill {
                  SwiftUI.Color.black.opacity(0.5)
                }
                .overlay {
                  Text("+\(album.overflow)").bloomFont(.title2).bloomWeight(.semibold).bloomForeground(BloomColor(.white))
                }
              }
            }
            .clipShape(UnevenRoundedRectangle(topLeadingRadius: CGFloat(cell.topLeft), bottomLeadingRadius: CGFloat(cell.bottomLeft),
                                              bottomTrailingRadius: CGFloat(cell.bottomRight), topTrailingRadius: CGFloat(cell.topRight),
                                              style: .continuous))
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(String.common(.photoOfCount, args: ["index": "\(cell.index + 1)", "count": "\(sources.count)"]))
            .accessibilityAddTraits(.isImage)
        }
      }
      .accessibilityElement(children: .contain)
      .accessibilityLabel(alt ?? String.common(.albumOfPhotos, args: ["count": "\(sources.count)"]))
    }
  }

  private func photo(_ source: String, fill: SwiftUI.Color) -> some View {
    RemotePicture(source: source, fit: .cover, placeholder: nil)
      .background(fill)
  }

  /// The cells' fill while they load.
  public func placeholderTint(_ color: BloomColor) -> Self { var m = self; m.placeholder = color; return m }
  /// The bubble's and the content's tints are the bubble's to paint (Kotlin takes none): kept for the chain.
  public func tint(_ color: BloomColor) -> Self { self }
  public func bubbleTint(_ color: BloomColor) -> Self { self }
  public func contentTint(_ color: BloomColor) -> Self { self }
  /// Its name for assistive technology (a photo's, or the album's).
  public func bloomLabel(_ text: String) -> Self { var m = self; m.alt = text; return m }
}
#endif
