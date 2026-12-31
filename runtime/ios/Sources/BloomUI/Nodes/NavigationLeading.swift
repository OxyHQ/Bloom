// `NavigationStack(root:, tabs:, leading: StoryCameraPage(), leadingOpen: $open) { … }`: the page before the first tab (a camera
// before Home, swiped to from the left), as Android draws it. Not drawn on iOS yet: the stack is its tabs, and the page is reached the
// way the app opens it otherwise (its `leadingOpen` binding is left as it is).
#if canImport(SwiftUI)
import SwiftUI
import Bloom

extension NavigationStack {
  public init<Leading: View>(
    root: R, tabs: [Bloom.Tab<R>] = [], sheets: [R] = [], related: [R] = [], beside: [R] = [], leading: Leading, leadingOpen: Binding<Bool>? = nil, depthMotion: Bool = false,
    @ViewBuilder destination: @escaping (R) -> Destination
  ) {
    self.init(root: root, tabs: tabs, sheets: sheets, related: related, beside: beside, depthMotion: depthMotion, destination: destination)
  }
}
#endif
