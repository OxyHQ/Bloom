// The top chrome stack (ADR 0020) on SwiftUI: ONE model of what is at the top of a screen, the same on the web, Android and iOS. Its
// members are the screen's top toolbar (the navigation bar; a pull's stretch is part of its foot), every view that sticks under it (a list's
// first sticky row: a feed's tab strip, folded or not) and the views declared as top content (`.floatingContentAnchor()`: Home's "What's
// new?" composer). From live inputs it derives one state, and every piece of the chrome reads that state and nothing else: the navigation
// bar's fill and the system's scroll edge effect (TopToolbar.swift), the live sticky row's own fill and the floating line of an "N new
// posts" pill (Lists.swift).
//
// `bloomChromeStackState` is the web's `chromeStackState` (`runtime/web/src/chrome-stack-model.ts`) and Kotlin's, the same pure function held
// to the same cases (`runtime/conformance/chrome-stack.cases`, ChromeStackTests.swift). `BloomChromeStack` is the screen's registry: the
// screen's top toolbar makes it and puts it in the environment (`\.bloomChromeStack`), and its members join it while they are drawn and
// leave it when they go. A member in a tab `TabContent` keeps out of sight is not shown, so it is never the live one; a `Collapsible` that
// shuts folds the member it is at once (Collapsible.swift).

import Observation
import SwiftUI

/// How much content goes under the live member before the stack is whole filled, points (the web's `STACK_RAMP`, Kotlin's 12.dp).
let bloomStackRamp = 12.0
/// How much the page scrolls before a lone toolbar's edge is whole, points (the web's and Kotlin's `STACK_EDGE_SCROLL`).
let bloomStackEdgeScroll = 72.0

/// The toolbar's presentation as the stack reads it: `floating` (transparent over the content), `bar` (opaque: `bar`, `navigation`),
/// `content` (the app's own view), `none`.
enum BloomStackToolbar: String, Sendable {
  case floating, bar, content, none
}

/// The toolbar's `.scrollEdge`: `auto` arrives with the scroll, `always` is there at rest, `soft` and `none` draw no edge of the toolbar's own.
enum BloomStackEdge: String, Sendable {
  case auto, inset, always, soft, none
}

/// A view of the stack under the toolbar: a sticky row (or top content), where it is and whether it draws anything.
struct BloomStackMember: Equatable, Sendable {
  /// Its top in the flow, from the toolbar's foot: where it is before it is held, so less than 0 once content has gone up under it. `nil`:
  /// not laid out (scrolled away above).
  var flow: Double?
  /// Its height.
  var height: Double
  /// Shown: laid out, in the tab in front.
  var shown: Bool
  /// Folded away by the `Collapsible` it is (Home's strip under the logo's tap).
  var folded = false

  /// Whether it draws anything: shown, not folded, not 0 high.
  var draws: Bool { shown && !folded && height > 0 }
}

struct BloomStackInput: Equatable, Sendable {
  var toolbar: BloomStackToolbar
  var edge: BloomStackEdge
  /// The toolbar's foot from the screen's top: its inset, its row, and a pull's stretch.
  var foot: Double
  /// How far the screen's live scroller has scrolled from its top (an overscroll counts as 0).
  var offset: Double
  /// The views pinned under the toolbar, in the order of the page.
  var members: [BloomStackMember]
  /// The views declared as top content (`.floatingContentAnchor()`), in the order of the page.
  var content: [BloomStackMember] = []
}

struct BloomStackState: Equatable, Sendable {
  /// The live pinned member's index among `members`, -1 when none is shown.
  var live: Int
  /// 0 at rest to 1 once `bloomStackRamp` of content lies beneath the live member.
  var stuck: Double
  /// The toolbar's opaque fill, 0 to 1.
  var fill: Double
  /// The toolbar's own edge, 0 to 1.
  var edge: Double
  /// The live member's own fill (the surface it paints), 0 to 1: the toolbar's and the member's are the same, so the stack reads as one block.
  var memberFill: Double
  /// A bar's own hairline at its foot: it gives way to the live member's own line as the member is held.
  var hairline: Double
  /// The stack's live height from the screen's top: the toolbar's foot, and the live member's height while it is held at that foot.
  var height: Double
  /// Where a floating view of the content hangs (an "N new posts" pill), from the toolbar's foot: under the live member wherever it is,
  /// under top content while it is on screen.
  var line: Double

  static let rest = bloomChromeStackState(BloomStackInput(toolbar: .none, edge: .auto, foot: 0, offset: 0, members: []))
}

private func clamp01(_ n: Double) -> Double { n <= 0 ? 0 : n >= 1 ? 1 : n }
/// To 3 decimals, half up (JavaScript's `Math.round`), as the web's and Kotlin's.
private func round3(_ n: Double) -> Double { (n * 1000 + 0.5).rounded(.down) / 1000 }

/// The stack's state for `input` (the web's `chromeStackState`).
func bloomChromeStackState(_ input: BloomStackInput) -> BloomStackState {
  let live = input.members.firstIndex { $0.draws } ?? -1
  let member: BloomStackMember? = live >= 0 ? input.members[live] : nil
  // Content beneath the live member: how far its flow place has gone up past the toolbar's foot. Not laid out (scrolled far away above): all of it.
  let under = member.map { $0.flow.map { -$0 } ?? bloomStackRamp } ?? 0
  let stuck = member == nil ? 0 : clamp01(under / bloomStackRamp)
  let offset = max(0, input.offset)
  let covered: Double = switch input.edge {
  case .always: 1
  case .auto: clamp01(offset / bloomStackEdgeScroll)
  case .inset: 0.65 + 0.35 * clamp01(offset / bloomStackEdgeScroll)
  case .soft, .none: 0
  }
  let grouped = input.edge == .inset && member != nil ? 0.65 + 0.35 * stuck : stuck
  let draws = (input.toolbar == .floating || input.toolbar == .bar) && input.edge != .none
  let fill = draws ? grouped : 0
  // Only the fill fades in. Fading out the gradient underneath it would reveal the page halfway through docking.
  let edge = draws && stuck < 1 ? covered : 0
  let hairline = input.toolbar == .bar ? 1 - stuck : 0
  // Held at the foot (or resting on it), or scrolled away above it: the member is part of the stack's height.
  let held = member?.flow.map { $0 <= 0 } ?? false
  let scrolledAway = member != nil && member?.flow == nil
  let height = input.foot + (held || scrolledAway ? member?.height ?? 0 : 0)
  // The floating line: under the live member where it is drawn (held at the foot once stuck), never above the foot; under the first top
  // content on screen.
  var line = member.map { Swift.max(0, Swift.max(0, $0.flow ?? 0) + $0.height) } ?? 0
  if let top = input.content.first(where: { $0.draws && $0.flow != nil }), let flow = top.flow {
    line = max(line, flow + top.height)
  }
  return BloomStackState(
    live: live,
    stuck: round3(stuck),
    fill: round3(fill),
    edge: round3(edge),
    memberFill: round3(member == nil ? 0 : grouped),
    hairline: round3(hairline),
    height: round3(height),
    line: round3(line)
  )
}

/// A view of a screen's stack, as the view reports itself (points on screen, the window's space).
@MainActor
final class BloomChromeMember {
  /// The stack it is in, while it is.
  weak var stack: BloomChromeStack?
  /// Where it is drawn: its top on screen; `nil` while it is not laid out.
  private(set) var drawnTop: Double?
  /// The top on screen of what follows it in the flow (a sticky row's first row): its own flow place is that less its height, wherever it
  /// is held; `nil` while that is not laid out.
  private(set) var followTop: Double?
  private(set) var height = 0.0
  /// In the tab in front (`\.bloomInSight`).
  var inSight = true { didSet { if inSight != oldValue { stack?.update() } } }
  /// Shut by the `Collapsible` it is.
  var folded = false { didSet { if folded != oldValue { stack?.update() } } }

  init() {}

  /// Its frame on screen, or `nil` once it is not laid out; `follows`: what follows it is right under it (a view in the flow that is
  /// never held).
  func drawn(_ frame: CGRect?, follows: Bool = false) {
    let top = frame.map { Double($0.minY) }
    let tall = frame.map { Double($0.height) } ?? height
    let next = follows ? frame.map { Double($0.maxY) } : followTop
    guard top != drawnTop || tall != height || next != followTop else { return }
    drawnTop = top
    height = tall
    followTop = next
    stack?.update()
  }

  /// The top on screen of what follows it in the flow, or `nil` once that is not laid out.
  func followed(at top: Double?) {
    guard top != followTop else { return }
    followTop = top
    stack?.update()
  }

  /// What the model reads of it, with the toolbar's foot at `foot`: not laid out, not shown; laid out, its place in the flow (from what follows
  /// it, else where it is drawn while that is under the foot); held with what followed it gone up: scrolled away.
  func member(foot: Double) -> BloomStackMember {
    guard let drawnTop else { return BloomStackMember(flow: nil, height: height, shown: false, folded: folded) }
    let flow: Double? = followTop.map { $0 - height - foot } ?? (drawnTop - foot > 0.5 ? drawnTop - foot : nil)
    return BloomStackMember(flow: flow, height: height, shown: inSight, folded: folded)
  }
}

/// A scroller of a screen: how far it has scrolled, and a pull's stretch past its top (the app's own indicator, `onPull`).
@MainActor
final class BloomChromeScroll {
  weak var stack: BloomChromeStack?
  /// How far it has scrolled from its top (an overscroll counts as 0).
  private(set) var offset = 0.0
  /// How far a pull has drawn it past its top, where the app draws the pull.
  private(set) var stretch = 0.0
  var inSight = true { didSet { if inSight != oldValue { stack?.update() } } }

  init() {}

  /// Its offset from its top, `y` (less than 0 past it); `pulls`: the app draws the pull (`onPull`), so the overscroll is a stretch of the
  /// toolbar's foot, the content under it moving down with it by the system's own bounce.
  func scrolled(to y: Double, pulls: Bool) {
    let offset = max(0, y)
    let stretch = pulls ? max(0, -y) : 0
    guard offset != self.offset || stretch != self.stretch else { return }
    self.offset = offset
    self.stretch = stretch
    stack?.update()
  }
}

/// A screen's top chrome stack: its members, and the one state the chrome reads. What it observes is its outputs, each changed only when
/// it changes, so a scroll that changes nothing the chrome draws draws nothing again.
@MainActor
@Observable
final class BloomChromeStack {
  /// The state the chrome draws.
  private(set) var state = BloomStackState.rest
  /// Where the floating line is on screen: the toolbar's foot (a pull's stretch with it) and the state's `line` under it.
  private(set) var lineTop = 0.0

  /// The screen's top toolbar.
  @ObservationIgnored var toolbar = BloomStackToolbar.none { didSet { if toolbar != oldValue { update() } } }
  @ObservationIgnored var edge = BloomStackEdge.auto { didSet { if edge != oldValue { update() } } }
  /// The toolbar's foot on screen (the navigation bar's), before a pull's stretch.
  @ObservationIgnored var foot = 0.0 { didSet { if foot != oldValue { update() } } }
  @ObservationIgnored private(set) var pinned: [BloomChromeMember] = []
  @ObservationIgnored private(set) var content: [BloomChromeMember] = []
  @ObservationIgnored private(set) var scrolls: [BloomChromeScroll] = []

  init() {}

  /// A view pinned under the toolbar joins (a list's first sticky row), after those that joined before.
  func pin(_ member: BloomChromeMember) {
    guard !pinned.contains(where: { $0 === member }) else { return }
    member.stack = self
    pinned.append(member)
    update()
  }

  /// A view declared as top content joins (`.floatingContentAnchor()`).
  func addContent(_ member: BloomChromeMember) {
    guard !content.contains(where: { $0 === member }) else { return }
    member.stack = self
    content.append(member)
    update()
  }

  /// A scroller of the screen joins.
  func addScroll(_ scroll: BloomChromeScroll) {
    guard !scrolls.contains(where: { $0 === scroll }) else { return }
    scroll.stack = self
    scrolls.append(scroll)
    update()
  }

  func remove(_ member: BloomChromeMember) {
    pinned.removeAll { $0 === member }
    content.removeAll { $0 === member }
    if member.stack === self { member.stack = nil }
    update()
  }

  func remove(_ scroll: BloomChromeScroll) {
    scrolls.removeAll { $0 === scroll }
    if scroll.stack === self { scroll.stack = nil }
    update()
  }

  /// The model's input, now: the live scroller is the first in sight; its stretch moves the toolbar's foot down, the content with it.
  var input: BloomStackInput {
    let scroll = scrolls.first { $0.inSight }
    let foot = self.foot + (scroll?.stretch ?? 0)
    return BloomStackInput(
      toolbar: toolbar,
      edge: edge,
      foot: foot,
      offset: scroll?.offset ?? 0,
      members: pinned.map { $0.member(foot: foot) },
      content: content.map { $0.member(foot: foot) }
    )
  }

  /// The state again from the members as they are now; what changed is published.
  func update() {
    let input = self.input
    let next = bloomChromeStackState(input)
    if next != state { state = next }
    let line = input.foot + next.line
    if line != lineTop { lineTop = line }
  }

  /// The live pinned member's own fill: the state's `memberFill` for the live member, none for another.
  func fill(of member: BloomChromeMember) -> Double {
    pinned.indices.contains(state.live) && pinned[state.live] === member ? state.memberFill : 0
  }
}

private struct BloomChromeStackKey: EnvironmentKey {
  static let defaultValue: BloomChromeStack? = nil
}

private struct BloomChromeMemberKey: EnvironmentKey {
  static let defaultValue: BloomChromeMember? = nil
}

extension EnvironmentValues {
  /// The screen's top chrome stack: made by its top toolbar (or by a list with none around it), joined by what is in it.
  var bloomChromeStack: BloomChromeStack? {
    get { self[BloomChromeStackKey.self] }
    set { self[BloomChromeStackKey.self] = newValue }
  }

  /// The member a view is drawn in (a list's first sticky row): the `Collapsible` that is it folds it.
  var bloomChromeMember: BloomChromeMember? {
    get { self[BloomChromeMemberKey.self] }
    set { self[BloomChromeMemberKey.self] = newValue }
  }
}

/// A member's part in its screen's stack: joined while it is drawn, shown or not as its tab is.
struct BloomChromeJoin: ViewModifier {
  enum Kind { case pinned, content }
  let member: BloomChromeMember
  let kind: Kind
  @Environment(\.bloomChromeStack) private var stack
  @Environment(\.bloomInSight) private var inSight

  func body(content: Content) -> some View {
    content
      .onAppear {
        member.inSight = inSight
        switch kind {
        case .pinned: stack?.pin(member)
        case .content: stack?.addContent(member)
        }
      }
      .onDisappear { stack?.remove(member) }
      .onChange(of: inSight) { _, now in member.inSight = now }
  }
}

/// A scroller's part in its screen's stack: its offset and a pull's stretch, the first in sight being the screen's.
struct BloomChromeScrollJoin: ViewModifier {
  let scroll: BloomChromeScroll
  @Environment(\.bloomChromeStack) private var stack
  @Environment(\.bloomInSight) private var inSight

  func body(content: Content) -> some View {
    content
      .onAppear {
        scroll.inSight = inSight
        stack?.addScroll(scroll)
      }
      .onDisappear { stack?.remove(scroll) }
      .onChange(of: inSight) { _, now in scroll.inSight = now }
  }
}

/// A view declared as top content (`.floatingContentAnchor()`): a member of its screen's stack while it is laid out, its flow place where it
/// is drawn.
struct BloomChromeContent: ViewModifier {
  @State private var member = BloomChromeMember()

  func body(content: Content) -> some View {
    content
      .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { member.drawn($0, follows: true) }
      .onDisappear { member.drawn(nil) }
      .modifier(BloomChromeJoin(member: member, kind: .content))
  }
}
