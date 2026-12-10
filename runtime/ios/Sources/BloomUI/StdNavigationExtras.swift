// A piece of the standard library that lives on BloomUI's types: Navigation.bloom's `Redirect(to:)` (a screen that is only an
// address: once it has appeared, the route its path names takes its place in the stack, as expo-router's `Redirect` does).
// Video.bloom's `VideoPlayer.keepAlive(_:onSuperseded:)` is `Nodes/Video.swift`'s.
#if canImport(SwiftUI)
import SwiftUI
import Bloom

/// `Redirect(to: "/")`: draws nothing and, once it has appeared, puts the route `path` names in place of the screen in front of
/// the stack (its entry replaced, none left behind; `/` the root pops back to it). A path no route of the app names, or a stack
/// whose front is not a `Routable` route (the redirecting screen at the root), leaves the stack as it is.
public struct Redirect: View {
  let path: String

  public init(to path: String) { self.path = path }

  public var body: some View {
    Color.clear
      .frame(width: 0, height: 0)
      .accessibilityHidden(true)
      .onAppear {
        let target = path
        // After the frame that drew it (the app's effect on it runs first), never during a view update.
        DispatchQueue.main.async { BloomRouter.current?.redirect(to: target) }
      }
  }
}

extension BloomRouter {
  /// The screen in front (the sheet, else the selected stack's last entry) replaced by the route `path` names.
  func redirect(to path: String) {
    if let front = sheet {
      guard let target = bloomRouteNamed(path, like: front) else { return }
      sheet = nil
      if !target.root { push(target.route) }
      return
    }
    guard var stack = paths[selected], let front = stack.last, let target = bloomRouteNamed(path, like: front) else { return }
    stack.removeLast()
    if !target.root { stack.append(target.route) }
    paths[selected] = stack
  }
}

/// The route of `front`'s own type that `path` names, and whether it is that type's root.
private func bloomRouteNamed(_ path: String, like front: AnyHashable) -> (route: AnyHashable, root: Bool)? {
  guard let routable = front.base as? any Routable else { return nil }
  return bloomParse(path, like: routable)
}

private func bloomParse<R: Routable>(_ path: String, like front: R) -> (route: AnyHashable, root: Bool)? {
  guard let route = R(path: path) else { return nil }
  return (AnyHashable(route), route.routeTag == R.routeTable.root)
}

#endif
