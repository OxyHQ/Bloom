// `SuggestionStack(cards, { greeting:, subtitle:, onSelect:, heading:, summary:, detail: })`: Bloom's welcome deck (`SuggestionStack.tsx`,
// as Kotlin's SuggestionStack.kt draws it, its numbers SuggestionStackMotion.kt's). A greeting over a stack of cards of which only the
// first two edges show; the first scroll unfolds them as the page moves, then the page scrolls through the open cards. One progress
// (0 folded, 1 open, from the scroll offset) drives the stack's fan, the cards' width, and the cover and detail of each card (their
// alphas add up to one, so a card never loses its text); the greeting leaves with the page. The opening between its ends (0 and
// `stop`) is magnetic: a release decides its end from where it is and where it was heading and glides there; past `stop` the page
// scrolls freely. A press on the cover opens it (the only card is selected at once); each open card has its action.
//
// The progress is read where it is drawn: each transform is a `visualEffect` that reads the scroll from its own geometry, so a frame
// of the opening re-evaluates no view body; only the phase (folded, opening, open) and whether the first card has scrolled away are
// state. The magnet is a `ScrollTargetBehavior`.
#if canImport(SwiftUI)
import SwiftUI
import Bloom

/// The deck's numbers (Bloom's `SuggestionStack.tsx` and `src/suggestion-stack/motion.ts`), in points.
enum BloomDeckMotion {
  static let gap: CGFloat = 16
  static let headingGap: CGFloat = 24
  static let plateOffset: CGFloat = 6
  static let minCover: CGFloat = 72
  static let radius: CGFloat = 24
  static let estimatedCardHeight: CGFloat = 296
  /// The speed (points a second) from which a release is a flick that picks its end whatever the position.
  static let flick: CGFloat = 120

  /// How far the page scrolls before the first card has opened (`unfold`) and where the opening stops (`stop`): from the first
  /// card's actual change in height.
  static func stack(coverTop: CGFloat, clearance: CGFloat, firstHeight: CGFloat, cover: CGFloat) -> (unfold: CGFloat, stop: CGFloat) {
    let stop = max(1, coverTop - clearance)
    let unfold = min(stop, max(64, min(224, (firstHeight - cover) * 0.85)))
    return (unfold, stop)
  }

  /// How open the deck is at scroll `y`: 0 to 1, or a step at the half when motion is reduced.
  static func unfoldAt(_ y: CGFloat, unfold: CGFloat, reduced: Bool) -> CGFloat {
    let t = max(0, min(1, y / unfold))
    return reduced ? (t >= 0.5 ? 1 : 0) : t
  }

  /// Only two edges show at rest: every card from the third on sits with the second.
  static func restingTop(_ index: Int, plateOffset: CGFloat = plateOffset) -> CGFloat { CGFloat(min(index, 2)) * plateOffset }

  /// Smoothstep: 0 at or below 0, 1 at or above 1, with no jump in the slope at either end.
  static func smoothstep(_ x: CGFloat) -> CGFloat {
    let c = max(0, min(1, x))
    return c * c * (3 - 2 * c)
  }

  /// How much of a card is its open detail at progress `t`; its cover is the rest (a short crossfade, a quarter of the opening).
  static func detailAt(_ t: CGFloat) -> CGFloat { smoothstep((t - 0.22) / 0.26) }

  /// How much of the top of card `index` the card in front of it still covers at progress `t`: not drawn there (it would show
  /// through the front card's translucent fill). The first card has nothing in front of it.
  static func coveredTop(_ index: Int, t: CGFloat, cover: CGFloat, gap: CGFloat = gap, plateOffset: CGFloat = plateOffset) -> CGFloat {
    if index == 0 { return 0 }
    let shelter = restingTop(index, plateOffset: plateOffset) - restingTop(index - 1, plateOffset: plateOffset)
    return max(0, (1 - t) * (cover - shelter) - t * gap)
  }

  /// Where the opening comes to rest (0 or `stop`) when a gesture ends at `at` with `velocity` (positive opens): a flick decides the
  /// end it points to, a slower release goes where it is heading (`at` plus 150 ms of it) and rests on the nearer end.
  static func snapTarget(_ at: CGFloat, velocity: CGFloat, stop: CGFloat) -> CGFloat {
    if stop <= 0 { return 0 }
    if velocity > flick { return stop }
    if velocity < -flick { return 0 }
    return (at + velocity * 0.15) * 2 >= stop ? stop : 0
  }

  /// Whether the page's own fling runs: only inside the open deck, and only if it lands there too.
  static func flingIsFree(_ at: CGFloat, landing: CGFloat, stop: CGFloat) -> Bool { at >= stop && landing >= stop }

  /// The deck's phase from the scroll: 0 at rest, 3 where the opening stops, 2 once the cards are open, 1 between.
  static func phase(_ scroll: CGFloat, stop: CGFloat, progress: CGFloat) -> Int {
    if scroll <= 1 { return 0 }
    if scroll >= stop - 1 { return 3 }
    if progress >= 0.92 { return 2 }
    return 1
  }

  /// Keeps the resting composition, then centres the folded deck between the header and the footer while the keyboard is up
  /// (`keyboardDeckOffset`); an open deck stays where it is.
  static func keyboardOffset(top: CGFloat, viewport: CGFloat, header: CGFloat, footer: CGFloat, deck: CGFloat, restingInset: CGFloat,
                             keyboardHeight: CGFloat, keyboardProgress: CGFloat, unfolded: CGFloat) -> CGFloat {
    if viewport <= 0 || keyboardProgress <= 0 || unfolded >= 1 { return 0 }
    let closedCenter = (header + viewport - restingInset - footer - deck) / 2
    let occluded = max(0, keyboardHeight - restingInset * keyboardProgress)
    let centered = top + (closedCenter - top) * keyboardProgress - occluded / 2
    return (max(header, min(top, centered)) - top) * (1 - unfolded)
  }

  /// Leave room for the cover and both edges before placing the greeting.
  /// A short adaptive panel can give up its heading gap and then its top inset.
  static func placement(viewport: CGFloat, heading: CGFloat, cover: CGFloat, adaptive: Bool) -> (top: CGFloat, gap: CGFloat) {
    let room = viewport - heading - cover - 2 * plateOffset
    let gap = adaptive ? max(8, min(headingGap, room - 16)) : headingGap
    let top = max(adaptive ? 6 : 16, min((viewport * 0.39).rounded(), room - gap))
    return (top, gap)
  }

  /// How many cards animate: the ones a folded deck can bring into view, at least three.
  static func animatedCount(_ count: Int, viewport: CGFloat, cover: CGFloat) -> Int {
    min(count, max(3, Int((viewport / max(1, cover)).rounded(.up)) + 1))
  }

  /// The scroll a view inside the deck reads from its own geometry: where it is laid out in the deck less where the scroll view shows it.
  static func offset(_ proxy: GeometryProxy) -> CGFloat {
    max(0, proxy.frame(in: .named(bloomDeckSpace)).minY - proxy.frame(in: .scrollView).minY)
  }
}

/// The deck's content's coordinate space.
private let bloomDeckSpace = "bloom.suggestion-stack"

/// The numbers a frame of the opening reads (captured by the deck's visual effects).
private struct BloomDeckFrame: Sendable {
  let unfold: CGFloat
  let stop: CGFloat
  let reduced: Bool
  let cover: CGFloat

  func progress(_ proxy: GeometryProxy) -> CGFloat {
    BloomDeckMotion.unfoldAt(min(stop, BloomDeckMotion.offset(proxy)), unfold: unfold, reduced: reduced)
  }
}

/// The scroll as the deck last saw it: what the magnet reads when a gesture ends (no view reads it, so it redraws nothing).
final class BloomDeckTracker: @unchecked Sendable {
  var offset: CGFloat = 0
}

/// The opening's magnet: a gesture that ends inside the opening (or lands there) rests on 0 or `stop`, carrying on where it was
/// heading; a fling inside the open deck is the page's own.
struct BloomDeckSnap: ScrollTargetBehavior {
  let stop: CGFloat
  let tracker: BloomDeckTracker

  func updateTarget(_ target: inout ScrollTarget, context: TargetContext) {
    let at = tracker.offset
    let landing = target.rect.minY
    guard stop > 0, !BloomDeckMotion.flingIsFree(at, landing: landing, stop: stop) else { return }
    // The page's decay projects about half a second of the release: its velocity, in points a second.
    let velocity = (landing - at) * 2
    target.rect.origin.y = BloomDeckMotion.snapTarget(at, velocity: velocity, stop: stop) > 0 ? stop : 0
  }
}

/// `SuggestionStack`'s options: the greeting, what a card's action says it chose, and the app's own parts in place of the defaults
/// (`heading` the greeting, `summary` a card's cover, `detail` an open card with its action to call).
public struct SuggestionStackOptions<Item>: BloomOptions {
  public var greeting = ""
  public var subtitle: String?
  public var onSelect: ((String) -> Void)?
  public var onReadingChange: ((Bool) -> Void)?
  /// Each new value folds the deck back to its top (the reading's close): a request, not a state.
  public var foldRequest = 0
  public var heading: AnyView?
  public var summary: ((Item) -> AnyView)?
  public var detail: ((Item, @escaping () -> Void) -> AnyView)?
  public init() {}
}

/// A card's words, read from the app's item by their fields' names (`id`, `icon`, `title`, `body`, `actionLabel`).
struct BloomDeckCard: Sendable, Equatable {
  let id: String
  let icon: String
  let title: String
  let body: String
  let action: String

  init(id: String, icon: String = "", title: String, body: String, action: String) {
    self.id = id
    self.icon = icon
    self.title = title
    self.body = body
    self.action = action
  }

  init(reading item: Any, index: Int) {
    id = bloomReflectedString(item, "id") ?? "\(index)"
    icon = bloomReflectedString(item, "icon") ?? ""
    title = bloomReflectedString(item, "title") ?? ""
    body = bloomReflectedString(item, "body") ?? ""
    action = bloomReflectedString(item, "actionLabel") ?? ""
  }
}

/// `SuggestionStack(cards, options)`: Bloom's welcome deck (see the file's head). `onSelect` hears the chosen card's id and
/// `onReadingChange` whether the first card has scrolled away, and each new `foldRequest` folds it back to its top. A covered card is out of the touch and the accessibility tree.
/// Reduced motion steps the opening. The folded deck is centred between the bar and the footer while the keyboard is up.
public struct SuggestionStack<Item>: View {
  let items: [Item]
  let cards: [BloomDeckCard]
  let options: SuggestionStackOptions<Item>
  var restoration: String?

  @Environment(\.adaptiveControls) private var adaptive
  @State private var viewport: CGFloat = 0
  @State private var headingHeight: CGFloat = 70
  @State private var cover: CGFloat = BloomDeckMotion.minCover
  @State private var heights: [String: CGFloat] = [:]
  @State private var phase = 0
  @State private var past = false
  @State private var chromeTop: CGFloat = 0
  @State private var bottomWithKeyboard: CGFloat = 0
  @State private var bottomAtRest: CGFloat = 0
  @State private var keyboardTallest: CGFloat = 1
  @State private var tracker = BloomDeckTracker()
  @Environment(\.accessibilityReduceMotion) private var reduced

  public init(_ items: [Item], _ options: SuggestionStackOptions<Item>) {
    self.items = items
    cards = items.enumerated().map { BloomDeckCard(reading: $0.element, index: $0.offset) }
    self.options = options
  }

  /// `.restorationKey("deck")`: the deck's scroll is kept under this key on Kotlin; a SwiftUI scroll keeps its place while the deck
  /// stays in the hierarchy.
  public func restorationKey(_ key: String) -> Self { var s = self; s.restoration = key; return s }

  public var body: some View {
    let clearance = chromeTop + 16
    let fit = adaptive && !cards.isEmpty
    let (top, gap) = BloomDeckMotion.placement(viewport: viewport, heading: headingHeight, cover: cover, adaptive: fit)
    let coverTop = top + headingHeight + gap
    let firstHeight = cards.first.flatMap { heights[$0.id] } ?? BloomDeckMotion.estimatedCardHeight
    let motion = BloomDeckMotion.stack(coverTop: coverTop, clearance: clearance, firstHeight: firstHeight, cover: cover)
    let frame = BloomDeckFrame(unfold: motion.unfold, stop: motion.stop, reduced: reduced, cover: cover)
    let open = phase >= 2
    let count = BloomDeckMotion.animatedCount(cards.count, viewport: viewport, cover: cover)
    let deckHeight = headingHeight + (cards.isEmpty ? 0 : gap + cover + 2 * BloomDeckMotion.plateOffset)
    let covered = max(0, bottomWithKeyboard - bottomAtRest)
    let lift = BloomDeckMotion.keyboardOffset(
      top: top, viewport: viewport, header: fit ? min(top, clearance) : clearance, footer: bottomAtRest, deck: deckHeight, restingInset: 0,
      keyboardHeight: covered, keyboardProgress: min(1, max(0, covered / max(1, keyboardTallest))),
      unfolded: frame.progressAt(tracker.offset))
    ScrollViewReader { reader in
      SwiftUI.ScrollView(.vertical) {
        SwiftUI.VStack(alignment: .center, spacing: 0) {
          heading(top: top, clearance: clearance, gap: gap)
          plates(frame: frame, open: open, count: count, reader: reader)
        }
        .offset(y: lift)
        .padding(.horizontal, 16)
        .padding(.top, top)
        .padding(.bottom, 20)
        .frame(maxWidth: 620)
        .frame(maxWidth: .infinity, minHeight: cards.isEmpty ? viewport : viewport + motion.stop, alignment: .top)
        .background(alignment: .top) {
          // Where the opening stops: a press on the cover glides the page here.
          SwiftUI.ZStack(alignment: .top) {
            // The top, where a fold request glides the page back to.
            SwiftUI.Color.clear.frame(height: 1).id(BloomDeckAnchor.top)
            SwiftUI.Color.clear.frame(height: 1).padding(.top, motion.stop).id(BloomDeckAnchor.stop)
          }
        }
        .coordinateSpace(.named(bloomDeckSpace))
        .onGeometryChange(for: CGFloat.self) { proxy in
          -proxy.frame(in: .scrollView).minY
        } action: { y in
          scrolled(max(0, y), frame: frame, coverTop: coverTop)
        }
      }
      .onChange(of: options.foldRequest) { _, _ in fold(reader) }
      .scrollIndicators(.hidden)
      .scrollDisabled(cards.isEmpty)
      .scrollTargetBehavior(BloomDeckSnap(stop: motion.stop, tracker: tracker))
      .ignoresSafeArea(.container, edges: .top)
      .ignoresSafeArea(.keyboard)
      .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { viewport = $0 }
    }
    .background {
      SwiftUI.Color.clear
        .onGeometryChange(for: EdgeInsets.self) { $0.safeAreaInsets } action: { insets in
          chromeTop = insets.top
          bottomWithKeyboard = insets.bottom
          let lifted = insets.bottom - bottomAtRest
          if lifted > keyboardTallest { keyboardTallest = lifted }
        }
    }
    .background {
      SwiftUI.Color.clear
        .ignoresSafeArea(.keyboard)
        .onGeometryChange(for: CGFloat.self) { $0.safeAreaInsets.bottom } action: { bottomAtRest = $0 }
    }
    .onDisappear { if past { options.onReadingChange?(false) } }
  }

  /// A frame of the scroll: the magnet's position, and the phase and the reading when they change.
  private func scrolled(_ offset: CGFloat, frame: BloomDeckFrame, coverTop: CGFloat) {
    tracker.offset = offset
    let next = BloomDeckMotion.phase(min(frame.stop, offset), stop: frame.stop, progress: frame.progressAt(offset))
    if next != phase { phase = next }
    let reading = !cards.isEmpty && offset > coverTop
    if reading != past {
      past = reading
      options.onReadingChange?(reading)
    }
  }

  /// A fold request: the page glides back to its top, as a press on the cover glides it open.
  private func fold(_ reader: ScrollViewProxy) {
    if reduced {
      reader.scrollTo(BloomDeckAnchor.top, anchor: .top)
    } else {
      withAnimation(.spring(response: 2 * .pi / 20, dampingFraction: 1)) { reader.scrollTo(BloomDeckAnchor.top, anchor: .top) }
    }
  }

  /// A press on the cover: the only card is chosen at once; otherwise the deck opens.
  private func activate(_ reader: ScrollViewProxy) {
    if cards.count == 1, let first = cards.first {
      options.onSelect?(first.id)
      return
    }
    if reduced {
      reader.scrollTo(BloomDeckAnchor.stop, anchor: .top)
    } else {
      // One critically damped spring (Kotlin's `StiffnessMediumLow`, 400).
      withAnimation(.spring(response: 2 * .pi / 20, dampingFraction: 1)) { reader.scrollTo(BloomDeckAnchor.stop, anchor: .top) }
    }
  }

  /// The greeting, which follows the scroll from the first point and is gone by the time the cards are under the bar.
  private func heading(top: CGFloat, clearance: CGFloat, gap: CGFloat) -> some View {
    let fade = adaptive && !cards.isEmpty ? max(1, min(24, top - (clearance - 16))) : 24
    return SwiftUI.VStack(alignment: .center, spacing: 4) {
      if let custom = options.heading {
        custom
      } else {
        Text(options.greeting)
          .bloomFont(.title2)
          .bloomWeight(.regular)
          .textAlign(.center)
          .accessibilityAddTraits(.isHeader)
        if let subtitle = options.subtitle {
          Text(subtitle).bloomFont(.title2).bloomWeight(.regular).bloomForeground(BloomColor(.muted)).textAlign(.center)
        }
      }
    }
    .frame(maxWidth: .infinity)
    .onGeometryChange(for: CGFloat.self) { $0.size.height.rounded(.up) } action: { headingHeight = $0 }
    .visualEffect { effect, proxy in
      effect.opacity(Double(max(0, min(1, (top - BloomDeckMotion.offset(proxy) - (clearance - 16)) / fade))))
    }
    .padding(.bottom, gap)
  }

  @ViewBuilder private func plates(frame: BloomDeckFrame, open: Bool, count: Int, reader: ScrollViewProxy) -> some View {
    let leading = plateOffsets(count)
    SwiftUI.VStack(spacing: BloomDeckMotion.gap) {
      ForEach(0..<count, id: \.self) { index in
        plate(index, frame: frame, open: open, count: count, plateOffset: leading.offsets[index], reader: reader)
      }
      if cards.count > count {
        let tail = leading.end
        SwiftUI.VStack(spacing: BloomDeckMotion.gap) {
          ForEach(count..<cards.count, id: \.self) { index in
            BloomDeckSurface {
              content(index, open: open, select: { options.onSelect?(cards[index].id) })
            }
          }
        }
        .visualEffect { effect, proxy in
          let t = frame.progress(proxy)
          return effect.opacity(Double(t)).offset(y: t == 1 ? 0 : -(tail - 2 * BloomDeckMotion.plateOffset) * (1 - t))
        }
        .accessibilityHidden(!open)
        .allowsHitTesting(open)
      }
    }
  }

  /// Where each animated card is laid out in the deck (from the heights known so far), and where the rest begin.
  private func plateOffsets(_ count: Int) -> (offsets: [CGFloat], end: CGFloat) {
    var offsets: [CGFloat] = []
    var leading: CGFloat = 0
    for index in 0..<count {
      offsets.append(leading)
      leading += height(index) + BloomDeckMotion.gap
    }
    return (offsets, leading)
  }

  private func height(_ index: Int) -> CGFloat {
    heights[cards[index].id] ?? max(BloomDeckMotion.estimatedCardHeight, cover)
  }

  /// One animated card. The plate's box is the card's full height and clips to its corner; the card inside slides up by what the cover
  /// leaves and its content slides back down, so nothing scales but the plates' widths.
  private func plate(_ index: Int, frame: BloomDeckFrame, open: Bool, count: Int, plateOffset: CGFloat, reader: ScrollViewProxy) -> some View {
    let card = cards[index]
    let height = height(index)
    let cover = frame.cover
    let depth = CGFloat(min(index, 2))
    let resting = BloomDeckMotion.restingTop(index)
    let reachable = index == 0 || open
    return SwiftUI.ZStack(alignment: .top) {
      BloomDeckSurface {
        content(index, open: open, select: { options.onSelect?(card.id) })
          .visualEffect { effect, proxy in
            let t = frame.progress(proxy)
            return effect.opacity(Double(BloomDeckMotion.detailAt(t))).offset(y: t == 1 ? 0 : (height - cover) * (1 - t))
          }
          // What lies under the card in front is not drawn (its fill is translucent): the line sits that far down the card.
          .mask(alignment: .top) {
            Rectangle().visualEffect { effect, proxy in
              let t = frame.progress(proxy)
              let above = BloomDeckMotion.coveredTop(index, t: t, cover: cover)
              return effect.offset(y: above <= 0 ? 0 : above + (height - cover) * (1 - t))
            }
          }
      }
      .onGeometryChange(for: CGFloat.self) { $0.size.height.rounded(.up) } action: { h in
        if h > 0, heights[card.id] != h { heights[card.id] = h }
      }
      .visualEffect { effect, proxy in
        let t = frame.progress(proxy)
        return effect.offset(y: t == 1 ? 0 : -(height - cover) * (1 - t))
      }
      if !open {
        coverFace(index)
          .visualEffect { effect, proxy in effect.opacity(Double(1 - BloomDeckMotion.detailAt(frame.progress(proxy)))) }
          .mask(alignment: .top) {
            Rectangle().visualEffect { effect, proxy in
              effect.offset(y: BloomDeckMotion.coveredTop(index, t: frame.progress(proxy), cover: cover))
            }
          }
          .modifier(BloomDeckCoverPress(first: index == 0, label: [card.title, card.body].filter { !$0.isEmpty }.joined(separator: ". "),
                                        expandable: cards.count > 1, onCover: { h in if h > 0 { self.cover = h } },
                                        press: { activate(reader) }))
      }
    }
    .clipShape(RoundedRectangle(cornerRadius: BloomDeckMotion.radius, style: .continuous))
    .visualEffect { effect, proxy in
      let t = frame.progress(proxy)
      return effect
        .scaleEffect(x: t == 1 ? 1 : 1 - depth * 0.035 * (1 - t), y: 1)
        .offset(y: t == 1 ? 0 : (resting - plateOffset) * (1 - t))
        .opacity(index > 2 && t == 0 ? 0 : 1)
    }
    .zIndex(Double(count - index))
    .accessibilityHidden(!reachable)
    .allowsHitTesting(reachable)
  }

  /// The front of a covered card: the app's summary, or its glyph and its title and body on one line each.
  private func coverFace(_ index: Int) -> some View {
    let card = cards[index]
    return SwiftUI.HStack(alignment: .center, spacing: 12) {
      if let summary = options.summary {
        summary(items[index])
      } else {
        BloomDeckOrnament(icon: card.icon)
        SwiftUI.VStack(alignment: .leading, spacing: 0) {
          Text(card.title).bloomFont(.title3).bloomWeight(.semibold).lines(1)
          Text(card.body).bloomFont(.title3).bloomWeight(.regular).bloomForeground(BloomColor(.muted)).lines(1)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
      }
    }
    .padding(.horizontal, 16)
    .padding(.vertical, 10)
    .frame(maxWidth: .infinity, minHeight: BloomDeckMotion.minCover, alignment: .leading)
  }

  /// What an open card holds: the app's own detail, or its title (a heading) and glyph, its body, and the action. A covered card's
  /// action has no press.
  private func content(_ index: Int, open: Bool, select: @escaping () -> Void) -> some View {
    let card = cards[index]
    let press: () -> Void = open ? select : {}
    return SwiftUI.VStack(alignment: .leading, spacing: 16) {
      if let detail = options.detail {
        detail(items[index], press)
      } else {
        SwiftUI.HStack(alignment: .center, spacing: 12) {
          Text(card.title).bloomFont(.title3).bloomWeight(.semibold)
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityAddTraits(.isHeader)
          BloomDeckOrnament(icon: card.icon)
        }
        Text(card.body).bloomFont(.title3).bloomWeight(.regular)
        Button(card.action)
          .size(.lg)
          .style(.outline)
          .tint(.neutral)
          .fullWidth()
          .bloomFrame(height: 48)
          .bloomOnPress { press() }
      }
    }
    .padding(20)
    .frame(maxWidth: .infinity, alignment: .leading)
    .accessibilityHidden(!open)
  }
}

private enum BloomDeckAnchor: Hashable {
  case top
  case stop
}

extension BloomDeckFrame {
  /// The progress at a scroll the deck holds (not read from a geometry).
  func progressAt(_ offset: CGFloat) -> CGFloat {
    BloomDeckMotion.unfoldAt(min(stop, max(0, offset)), unfold: unfold, reduced: reduced)
  }
}

/// A card's surface: the solid material (the card colour), 24 round, clipping what it holds.
private struct BloomDeckSurface<Content: View>: View {
  let content: Content
  init(@ViewBuilder content: () -> Content) { self.content = content() }
  var body: some View {
    let shape = RoundedRectangle(cornerRadius: BloomDeckMotion.radius, style: .continuous)
    content
      .frame(maxWidth: .infinity, alignment: .leading)
      .bloomMaterial(.solid(.card), in: shape)
      .clipShape(shape)
  }
}

/// A card's glyph: decoration, out of the accessibility tree.
private struct BloomDeckOrnament: View {
  let icon: String
  var body: some View {
    if !icon.isEmpty {
      Text(icon).bloomFont(.caption1).bloomWeight(.regular).textAlign(.center).accessibilityHidden(true)
    }
  }
}

/// The first card's cover: it measures the folded height and opens the deck when pressed (a button named by the card, "collapsed"
/// while there are cards to unfold). Another card's cover is decoration.
private struct BloomDeckCoverPress: ViewModifier {
  let first: Bool
  let label: String
  let expandable: Bool
  let onCover: (CGFloat) -> Void
  let press: () -> Void

  func body(content: Content) -> some View {
    if first {
      content
        .onGeometryChange(for: CGFloat.self) { $0.size.height.rounded(.up) } action: { onCover($0) }
        .contentShape(Rectangle())
        .onTapGesture { press() }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(label)
        .accessibilityValue(expandable ? "collapsed" : "")
        .accessibilityAddTraits(.isButton)
        .accessibilityAction { press() }
    } else {
      content.accessibilityHidden(true)
    }
  }
}
#endif
