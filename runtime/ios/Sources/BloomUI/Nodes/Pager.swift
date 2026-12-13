// `Pager($page) { … }` on SwiftUI, as the DOM's `pager.ts` and Compose's `Pager.kt` draw it: the pages side by side, each the
// pager's size, one in front, swiped one at a time. A drag follows the finger; a fling past half a page per second, or a drag past
// half a page, turns one page. The binding is the page in front, both ways.
//
// `.pageTransition(.cube)` turns the pages as the outside of a cube while they move (each about the edge it shares with its
// neighbour), `.fade` fades them across in place, `.slide` (the default) only slides. Under Reduce Motion a cube fades.
#if canImport(SwiftUI)
import SwiftUI

public struct Pager<Content: View>: View {
  @Binding var selection: Int
  var transition: Tokens.PageTransition = .slide
  let content: Content

  public init(_ selection: Binding<Int>, @ViewBuilder content: () -> Content) {
    _selection = selection
    self.content = content()
  }

  /// `Pager($page, count) { index in … }` (Compose's `HorizontalPager(pageCount) { page -> … }`, the DOM's `PagerPages`): a page for each
  /// index below `count`, of which `page` draws only the one in front and the one on each side of it (the page a turn shows is ready);
  /// every page is the pager's own box, which holds a far page's room with nothing in it.
  public init<Page: View>(_ selection: Binding<Int>, _ count: Int, @ViewBuilder page: @escaping (Int) -> Page)
  where Content == PagerPages<Page> {
    _selection = selection
    self.content = PagerPages(selection: selection, count: count, page: page)
  }

  /// `.pageTransition(.cube)`: how the pages turn.
  public func pageTransition(_ transition: Tokens.PageTransition) -> Self {
    var copy = self
    copy.transition = transition
    return copy
  }

  public var body: some View {
    GeometryReader { proxy in
      _VariadicView.Tree(PagerTrack(selection: $selection, width: proxy.size.width, transition: transition)) { content }
    }
    .clipped()
  }
}

/// The pages of `Pager($page, count) { index in … }`: one box each, the page drawn in it only near the one in front.
public struct PagerPages<Page: View>: View {
  @Binding var selection: Int
  let count: Int
  let page: (Int) -> Page

  /// The pages on each side of the one in front that are drawn: the one a turn shows next.
  private static var near: Int { 1 }

  public var body: some View {
    ForEach(0..<max(count, 0), id: \.self) { index in
      SwiftUI.ZStack {
        if abs(index - selection) <= Self.near { page(index) }
      }
    }
  }
}

/// The pages laid side by side, each placed from where the pager is (its page plus the drag, in pages).
struct PagerTrack: _VariadicView_MultiViewRoot {
  @Binding var selection: Int
  let width: CGFloat
  let transition: Tokens.PageTransition
  @GestureState private var drag: CGFloat = 0
  @Environment(\.accessibilityReduceMotion) private var reduceMotion
  @Environment(\.layoutDirection) private var direction

  func body(children: _VariadicView.Children) -> some View {
    let count = children.count
    let sign: CGFloat = direction == .rightToLeft ? -1 : 1
    let position = CGFloat(selection) - sign * drag / max(width, 1)
    let style = reduceMotion && transition == .cube ? .fade : transition
    ZStack {
      ForEach(Array(children.enumerated()), id: \.element.id) { index, page in
        let offset = CGFloat(index) - position
        page
          .frame(width: width)
          .modifier(PageFace(offset: offset, width: width, sign: sign, transition: style))
      }
    }
    .frame(width: width, alignment: .leading)
    .contentShape(Rectangle())
    .gesture(
      DragGesture(minimumDistance: 12)
        .updating($drag) { value, state, _ in
          guard abs(value.translation.width) > abs(value.translation.height) else { return }
          state = value.translation.width
        }
        .onEnded { value in
          let pages = -sign * value.predictedEndTranslation.width / max(width, 1)
          let moved = -sign * value.translation.width / max(width, 1)
          var target = selection
          if pages > 0.5 || moved > 0.5 { target += 1 } else if pages < -0.5 || moved < -0.5 { target -= 1 }
          withAnimation(.spring(response: 0.35, dampingFraction: 0.9)) {
            selection = min(max(target, 0), max(count - 1, 0))
          }
        }
    )
    .animation(.spring(response: 0.35, dampingFraction: 0.9), value: selection)
    .accessibilityAdjustableAction { change in
      switch change {
      case .increment: selection = min(selection + 1, max(count - 1, 0))
      case .decrement: selection = max(selection - 1, 0)
      @unknown default: break
      }
    }
  }
}

/// One page at `offset` pages from the front: slid by it, turned on the cube's edge, or faded in place.
struct PageFace: ViewModifier {
  let offset: CGFloat
  let width: CGFloat
  let sign: CGFloat
  let transition: Tokens.PageTransition

  func body(content: Content) -> some View {
    let near = abs(offset) < 1
    switch transition {
    case .fade:
      content.opacity(Double(max(0, 1 - abs(offset)))).allowsHitTesting(abs(offset) < 0.5)
    case .cube:
      content
        .rotation3DEffect(
          .degrees(Double(90 * offset * sign)),
          axis: (x: 0, y: 1, z: 0),
          anchor: (offset < 0) == (sign > 0) ? .trailing : .leading,
          perspective: 0.6
        )
        .offset(x: offset * width * sign)
        .opacity(near ? 1 : 0)
        .allowsHitTesting(abs(offset) < 0.5)
    case .slide:
      content.offset(x: offset * width * sign).opacity(abs(offset) < 1.5 ? 1 : 0).allowsHitTesting(abs(offset) < 0.5)
    }
  }
}
#endif
