// `.sharedElement(id)` on SwiftUI: the system's zoom navigation transition (iOS 18), as the web's View Transitions and Android's stack
// overlay move the same view between two screens. A shared view is a transition source (`matchedTransitionSource`) in the stack's one
// namespace; pressing it remembers its id, and the screen that press pushes zooms out of it (`navigationTransition(.zoom)`) and back into
// it as it goes, following the back swipe, which the system makes interruptible. Before iOS 18 the screen slides as any other.

import SwiftUI

/// The namespace a stack's shared views and the screens they open meet in, and the id of the shared view pressed last.
@MainActor
final class BloomSharedElements: ObservableObject {
  /// The id of the shared view pressed last, taken by the screen its press pushes.
  var pressed: String?
  /// The id each pushed route zooms out of, taken once as the route is first drawn.
  var sources: [AnyHashable: String] = [:]

  func source(of route: AnyHashable) -> String? {
    if let held = sources[route] { return held }
    guard let id = pressed else { return nil }
    pressed = nil
    sources[route] = id
    return id
  }
}

private struct BloomSharedNamespaceKey: EnvironmentKey {
  static let defaultValue: Namespace.ID? = nil
}

private struct BloomSharedElementsKey: EnvironmentKey {
  static let defaultValue: BloomSharedElements? = nil
}

extension EnvironmentValues {
  var bloomSharedNamespace: Namespace.ID? {
    get { self[BloomSharedNamespaceKey.self] }
    set { self[BloomSharedNamespaceKey.self] = newValue }
  }

  var bloomSharedElements: BloomSharedElements? {
    get { self[BloomSharedElementsKey.self] }
    set { self[BloomSharedElementsKey.self] = newValue }
  }
}

/// A shared view: the zoom's source in the stack's namespace, its press remembered.
private struct SharedElementSource: ViewModifier {
  let id: String
  @Environment(\.bloomSharedNamespace) private var namespace
  @Environment(\.bloomSharedElements) private var elements

  func body(content: Content) -> some View {
    #if os(iOS)
    if #available(iOS 18.0, *), let namespace {
      content
        .matchedTransitionSource(id: id, in: namespace)
        .simultaneousGesture(TapGesture().onEnded {
          // A gesture's end runs on the main thread: the press is remembered before the push it makes is drawn.
          MainActor.assumeIsolated { elements?.pressed = id }
        })
    } else {
      content
    }
    #else
    content
    #endif
  }
}

/// A pushed screen: zooms out of the shared view whose press pushed it, and back into it as it goes.
private struct SharedElementDestination: ViewModifier {
  let route: AnyHashable
  @Environment(\.bloomSharedNamespace) private var namespace
  @Environment(\.bloomSharedElements) private var elements

  func body(content: Content) -> some View {
    #if os(iOS)
    if #available(iOS 18.0, *), let namespace, let id = elements?.source(of: route) {
      content.navigationTransition(.zoom(sourceID: id, in: namespace))
    } else {
      content
    }
    #else
    content
    #endif
  }
}

/// The stack's namespace and press memory, given to every screen it draws.
struct SharedElementScope: ViewModifier {
  @Namespace private var namespace
  @StateObject private var elements = BloomSharedElements()

  func body(content: Content) -> some View {
    content
      .environment(\.bloomSharedNamespace, namespace)
      .environment(\.bloomSharedElements, elements)
  }
}

extension View {
  /// `.sharedElement(id)`: the view is the same thing on two screens; the screen its press pushes zooms out of it.
  public func bloomSharedElement(_ id: String) -> some View { modifier(SharedElementSource(id: id)) }

  /// A pushed screen of the stack, zooming out of the shared view pressed to push it (`.sharedElement`).
  func bloomSharedDestination(_ route: AnyHashable) -> some View { modifier(SharedElementDestination(route: route)) }

  /// A stack's shared views meet in one namespace.
  func bloomSharedElementScope() -> some View { modifier(SharedElementScope()) }
}
