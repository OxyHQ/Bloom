// Bloom's stacks on SwiftUI, laid out as React Native lays them out (Yoga), not as SwiftUI's
// stacks do: today's Bloom is flexbox, and pixel parity is with today.
//
// | Bloom (React Native) | SwiftUI's own stacks | here |
// |---|---|---|
// | children `alignItems: stretch` by default | centred, hugging | stretch by default |
// | `gap` 0 by default | a platform spacing (~8) | 0 by default |
// | `.grow()`: `flex: 1` (grow 1, shrink 1, basis 0) | `Spacer`/`frame(maxWidth:)` | grow from basis 0 |
// | `.shrink(.normal)`: `flexShrink: 1`; RN's default shrink is 0 | everything compresses | only a child that shrinks does |
// | `width: '100%'` (`.frame(width: .full)`) | `frame(maxWidth: .infinity)` | the parent's whole cross size |
// | `width: '55%'` (`.frame(width: "55%")`) | none | that share of the stack's room, on either axis |
// | `justifyContent: flex-start` | centred in a larger frame | start |
//
// A stack reports, on its cross axis, the size it is proposed when that is finite (a
// stretched child takes its parent's width), and its content's otherwise; on its main axis, its
// content's, or the proposal when a child grows into it. A parent that aligns its children
// anywhere but `stretch` first asks a child its ideal size and proposes `min(ideal, room)`:
// React Native's fit-content.
#if canImport(SwiftUI)
import SwiftUI

/// How a stack places its children across (`align`).
public enum BloomCrossAlign: Sendable { case start, center, end, stretch, baseline }

/// How a stack distributes free room along (`justify`).
public enum BloomJustify: Sendable { case start, center, end, spaceBetween, spaceAround, spaceEvenly }

/// A child's flex factors, set by `.bloomGrow()` / `.bloomShrink()` / `.bloomFrame(width: .full)`.
public struct BloomFlex: Sendable, Equatable {
  public var grow: Double = 0
  public var shrink: Double = 0
  /// `flex: 1` sets the basis to 0: the child's main size is only what it grows into.
  public var zeroBasis = false
  /// `width: 100%` (main axis of a row, cross of a column) / `height: 100%`.
  public var fullWidth = false
  public var fullHeight = false
  /// `width: 55%` / `height: 55%`: a share of the stack's room that is not all of it (`.frame(width: "55%")`). The child's
  /// fraction frame takes the share of what it is offered, so the stack offers it the whole room on that axis.
  public var widthShare: Double? = nil
  public var heightShare: Double? = nil
  /// `alignSelf`, overriding the parent's `align`.
  public var alignSelf: BloomCrossAlign? = nil
  /// `.basis(length)`: the main length before the room left is shared, over a flex's basis (points, a share of the stack's
  /// room, or `fit`: the content's).
  public var basis: Tokens.Length? = nil
  public init() {}
}

struct BloomFlexKey: LayoutValueKey {
  static let defaultValue = BloomFlex()
}

// Independent layout values let a later shrink or frame leave the growth and basis in place.
struct FlexGrowKey: LayoutValueKey { static let defaultValue = 0.0 }
struct FlexShrinkKey: LayoutValueKey { static let defaultValue = 0.0 }
struct FlexZeroBasisKey: LayoutValueKey { static let defaultValue = false }
/// `.basis(length)`: the child's length along the stack's axis before the room left is shared (CSS's `flex-basis`), over a flex's.
struct FlexBasisKey: LayoutValueKey { static let defaultValue: Tokens.Length? = nil }
/// `.alignSelf(…)`, its own value so a frame or a flex set after it leaves it in place.
struct FlexAlignSelfKey: LayoutValueKey { static let defaultValue: BloomCrossAlign? = nil }

private extension LayoutSubview {
  var bloomFlex: BloomFlex {
    var result = self[BloomFlexKey.self]
    result.grow = self[FlexGrowKey.self]
    result.shrink = self[FlexShrinkKey.self]
    result.zeroBasis = self[FlexZeroBasisKey.self]
    if let align = self[FlexAlignSelfKey.self] { result.alignSelf = align }
    result.basis = self[FlexBasisKey.self]
    return result
  }
}

/// Yoga's row and column, the subset Bloom's stacks use.
public struct BloomFlexLayout: Layout {
  public var axis: Axis
  public var gap: CGFloat
  public var align: BloomCrossAlign
  public var justify: BloomJustify

  public init(axis: Axis, gap: CGFloat = 0, align: BloomCrossAlign = .stretch, justify: BloomJustify = .start) {
    self.axis = axis
    self.gap = gap
    self.align = align
    self.justify = justify
  }

  public struct Cache {
    var lines: [Line] = []
    var key: Key? = nil
  }

  struct Key: Equatable, Sendable {
    var main: CGFloat?
    var cross: CGFloat?
  }

  /// One child's resolved main and cross sizes.
  struct Line {
    var main: CGFloat
    var cross: CGFloat
  }

  public func makeCache(subviews: Subviews) -> Cache { Cache() }

  private func main(_ p: ProposedViewSize) -> CGFloat? { axis == .vertical ? p.height : p.width }
  private func cross(_ p: ProposedViewSize) -> CGFloat? { axis == .vertical ? p.width : p.height }
  private func propose(main: CGFloat?, cross: CGFloat?) -> ProposedViewSize {
    axis == .vertical ? ProposedViewSize(width: cross, height: main) : ProposedViewSize(width: main, height: cross)
  }
  private func size(main: CGFloat, cross: CGFloat) -> CGSize {
    axis == .vertical ? CGSize(width: cross, height: main) : CGSize(width: main, height: cross)
  }
  private func mainOf(_ s: CGSize) -> CGFloat { axis == .vertical ? s.height : s.width }
  private func crossOf(_ s: CGSize) -> CGFloat { axis == .vertical ? s.width : s.height }

  private func finite(_ v: CGFloat?) -> CGFloat? {
    guard let v, v.isFinite else { return nil }
    return v
  }

  private func alignment(of child: LayoutSubview) -> BloomCrossAlign {
    child.bloomFlex.alignSelf ?? align
  }

  private func isFullCross(_ flex: BloomFlex) -> Bool { axis == .vertical ? flex.fullWidth : flex.fullHeight }
  private func isFullMain(_ flex: BloomFlex) -> Bool { axis == .vertical ? flex.fullHeight : flex.fullWidth }
  private func crossShare(_ flex: BloomFlex) -> CGFloat? { (axis == .vertical ? flex.widthShare : flex.heightShare).map { CGFloat($0) } }
  private func mainShare(_ flex: BloomFlex) -> CGFloat? { (axis == .vertical ? flex.heightShare : flex.widthShare).map { CGFloat($0) } }

  /// Whether a child takes all the room along an axis it is given: it is `100%` there, or it reports an endless size when
  /// offered one (a `.frame(width: .full)` inside it: as in SwiftUI and Compose, a full child widens the stacks around it).
  private func wantsAll(_ child: LayoutSubview, crossAxis: Bool) -> Bool {
    let flex = child.bloomFlex
    if crossAxis ? isFullCross(flex) : isFullMain(flex) { return true }
    let probe = crossAxis ? propose(main: nil, cross: .infinity) : propose(main: .infinity, cross: nil)
    let size = child.sizeThatFits(probe)
    return !(crossAxis ? crossOf(size) : mainOf(size)).isFinite
  }

  /// The cross size a child is given: the whole room when it stretches (or is `100%`), its
  /// fit-content size otherwise.
  /// A `.basis(length)`'s main length: its points, its share of the stack's room, or (`fit`) the content's; none for `auto`, or a
  /// share with no room to take it from (the flex's own basis then).
  private func explicitBasis(_ length: Tokens.Length, _ child: LayoutSubview, room: CGFloat?, crossRoom: CGFloat?) -> CGFloat? {
    switch length.measure {
    case .points(let p): return CGFloat(p)
    case .fraction(let f): return room.map { $0 * CGFloat(f) }
    case .fit:
      let cross = crossProposal(child, room: crossRoom, main: nil)
      return mainOf(child.sizeThatFits(propose(main: nil, cross: cross)))
    case .auto: return nil
    }
  }

  private func crossProposal(_ child: LayoutSubview, room: CGFloat?, main: CGFloat?) -> CGFloat? {
    guard let room else { return nil }
    let flex = child.bloomFlex
    if crossShare(flex) != nil || alignment(of: child) == .stretch || wantsAll(child, crossAxis: true) { return room }
    let ideal = crossOf(child.sizeThatFits(propose(main: main, cross: nil)))
    return min(ideal, room)
  }

  /// Resolves every child's main and cross size for the room proposed (Yoga's algorithm, one
  /// line, no wrap). A share (`width: 55%`) is of `offered`, the room the stack itself was offered (its bounds may hug less).
  func resolve(_ proposal: ProposedViewSize, _ children: Subviews, offered: ProposedViewSize? = nil) -> [Line] {
    let mainRoom = finite(main(proposal))
    let crossRoom = finite(cross(proposal))
    let shareMain = finite(main(offered ?? proposal)) ?? mainRoom
    let shareCross = finite(cross(offered ?? proposal)) ?? crossRoom
    let gaps = gap * CGFloat(max(0, children.count - 1))
    // 1. Each child's basis: its content's main size at its cross size (0 under `flex: 1`).
    var basis: [CGFloat] = []
    for child in children {
      let flex = child.bloomFlex
      // `flex: 1` with no room to grow into (a scroll's content): the content's size, where Yoga
      // would collapse the child to 0 and let it overflow.
      if let length = flex.basis, let given = explicitBasis(length, child, room: shareMain, crossRoom: crossRoom) {
        basis.append(given)
      } else if flex.zeroBasis && mainRoom != nil {
        basis.append(0)
      } else if isFullMain(flex), let mainRoom {
        // An inner full frame can pass its layout value through an outer
        // fixed or capped frame. Offer the room, then distribute what the
        // child actually leaves to its siblings. SwiftUI caches the same
        // proposal for the cross-size pass of an unconstrained full frame.
        let cross = crossProposal(child, room: crossRoom, main: mainRoom)
        let measured = child.sizeThatFits(propose(main: mainRoom, cross: cross))
        basis.append(min(mainRoom, mainOf(measured)))
      } else if let share = mainShare(flex), let shareMain {
        basis.append(shareMain * share)
      } else {
        let cross = crossProposal(child, room: crossRoom, main: nil)
        basis.append(mainOf(child.sizeThatFits(propose(main: nil, cross: cross))))
      }
    }
    // 2. The free room, grown into or shrunk out of.
    var mains = basis
    if let mainRoom {
      let free = mainRoom - gaps - basis.reduce(0, +)
      if free > 0 {
        let grows = children.map { $0.bloomFlex.grow }
        let total = grows.reduce(0, +)
        if total > 0 {
          for i in mains.indices where grows[i] > 0 { mains[i] += free * grows[i] / total }
        }
      } else if free < 0 {
        // Yoga scales each child's shrink by its basis.
        let weights = children.indices.map { children[$0].bloomFlex.shrink * basis[$0] }
        let total = weights.reduce(0, +)
        if total > 0 {
          for i in mains.indices where weights[i] > 0 { mains[i] = max(0, mains[i] + free * weights[i] / total) }
        }
      }
    }
    // 3. Each child's cross size at its resolved main size.
    var lines: [Line] = []
    for (i, child) in children.enumerated() {
      let flex = child.bloomFlex
      // Wrapping text and native editors need their resolved width to measure their height.
      var cross = crossProposal(child, room: crossRoom, main: mains[i])
      if crossShare(flex) != nil, let shareCross { cross = shareCross }
      let share = mainShare(flex) != nil && shareMain != nil
      let measured = child.sizeThatFits(propose(main: share ? shareMain : mains[i], cross: cross))
      var c = crossOf(measured)
      if let room = shareCross, let part = crossShare(flex) {
        c = room * part
      } else if let room = crossRoom, alignment(of: child) == .stretch || isFullCross(flex) || cross == room {
        c = room
      }
      // A child that did not grow or shrink keeps the main size it measured at its cross.
      let m = mains[i] == basis[i] && !flex.zeroBasis && flex.basis == nil && !isFullMain(flex) && !share ? mainOf(measured) : mains[i]
      lines.append(Line(main: m, cross: c))
    }
    return lines
  }

  public func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout Cache) -> CGSize {
    let lines = resolve(proposal, subviews)
    cache.lines = lines
    cache.key = Key(main: main(proposal), cross: cross(proposal))
    let gaps = gap * CGFloat(max(0, subviews.count - 1))
    let content = lines.map(\.main).reduce(0, +) + gaps
    let grows = subviews.contains { $0.bloomFlex.grow > 0 }
    let mainSize = (grows || justify != .start) ? (finite(main(proposal)) ?? content) : content
    let crossContent = lines.map(\.cross).max() ?? 0
    var crossSize = finite(cross(proposal)) ?? crossContent
    // Offered endless room (a stack around this one asking how far it would go): endless when a child would take it all.
    var endlessMain = mainSize
    if main(proposal) == .infinity && subviews.contains(where: { wantsAll($0, crossAxis: false) }) { endlessMain = .infinity }
    if cross(proposal) == .infinity && subviews.contains(where: { wantsAll($0, crossAxis: true) }) { crossSize = .infinity }
    return size(main: endlessMain, cross: crossSize)
  }

  public func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout Cache) {
    let placed = ProposedViewSize(bounds.size)
    let lines = cache.key == Key(main: main(placed), cross: cross(placed)) && cache.lines.count == subviews.count
      ? cache.lines : resolve(placed, subviews, offered: proposal)
    let mainExtent = mainOf(bounds.size)
    let crossExtent = crossOf(bounds.size)
    let content = lines.map(\.main).reduce(0, +) + gap * CGFloat(max(0, subviews.count - 1))
    let free = max(0, mainExtent - content)
    let n = CGFloat(subviews.count)
    var cursor: CGFloat
    var between = gap
    switch justify {
    case .start: cursor = 0
    case .center: cursor = free / 2
    case .end: cursor = free
    case .spaceBetween:
      cursor = 0
      if n > 1 { between += free / (n - 1) }
    case .spaceAround:
      cursor = n > 0 ? free / n / 2 : 0
      between += n > 0 ? free / n : 0
    case .spaceEvenly:
      cursor = free / (n + 1)
      between += free / (n + 1)
    }
    let origin = axis == .vertical ? (bounds.minY, bounds.minX) : (bounds.minX, bounds.minY)
    for (i, child) in subviews.enumerated() {
      let line = lines[i]
      let offset: CGFloat = switch alignment(of: child) {
      case .start, .stretch, .baseline: 0
      case .center: (crossExtent - line.cross) / 2
      case .end: crossExtent - line.cross
      }
      let point = axis == .vertical
        ? CGPoint(x: origin.1 + offset, y: origin.0 + cursor)
        : CGPoint(x: origin.0 + cursor, y: origin.1 + offset)
      // A share's fraction frame takes its share of the whole room the stack was offered, which it is offered in turn.
      let flex = child.bloomFlex
      let main = mainShare(flex) != nil ? finite(self.main(proposal)) ?? mainExtent : line.main
      let cross = crossShare(flex) != nil ? finite(self.cross(proposal)) ?? crossExtent : line.cross
      child.place(at: point, anchor: .topLeading, proposal: propose(main: main, cross: cross))
      cursor += line.main + between
    }
  }
}

extension BloomCrossAlign {
  init(_ token: Tokens.Alignment) {
    switch token {
    case .start: self = .start
    case .center: self = .center
    case .end: self = .end
    case .stretch: self = .stretch
    case .baseline: self = .baseline
    }
  }
}
#endif
