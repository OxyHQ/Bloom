// The system's back swipe on a Bloom stack, as Android's Back and the web's history back. A pushed screen follows the finger from
// the leading edge (and, on iOS 26, from anywhere in its content) and, let go, leaves: SwiftUI writes the stack's path, the router
// answers a screen opened with `present(route)` with nothing (`BloomPresentations.settle`). It works whether or not the screen draws
// the system's back button: hiding it (`.navigationBarBackButtonHidden()`, a toolbar's own back) turns UIKit's swipe off, and
// Android's Back never depends on the button. A screen with its own back (`.onBack { … }`) takes the swipe instead: let go past a
// third of the width (or flung), its action runs, as Android's `OnBack` runs it once the gesture is let go; the action decides
// whether the screen leaves (`dismiss()`). The root (nothing under it, `canDismiss()` false for the stack) has no swipe, so it never
// takes the edge from a drawer.
#if canImport(SwiftUI)
import SwiftUI

/// What a stack's edge swipe does with the screen in front.
enum BloomBackSwipe: Equatable {
  /// Nothing: the root, or a transition under way.
  case none
  /// The system's interactive pop: the screen follows the finger and, let go, leaves.
  case pop
  /// The screen's own back (`.onBack`) runs once the swipe is let go.
  case own
}

/// The swipe of a stack `depth` screens deep (1 the root) whose screen in front has its own back or not.
func bloomBackSwipe(depth: Int, ownBack: Bool, transitioning: Bool) -> BloomBackSwipe {
  if transitioning || depth <= 1 { return .none }
  return ownBack ? .own : .pop
}

/// Whether a swipe let go `translation` points along a screen `width` wide at `velocity` points a second goes back.
func bloomBackSwipeCommits(translation: Double, velocity: Double, width: Double) -> Bool {
  translation > width / 3 || (velocity > 600 && translation > 0)
}

#if canImport(UIKit) && !os(watchOS)
import UIKit

/// One per navigation controller: the delegate of its pop gestures and the owner of the own-back swipe.
@MainActor
final class BloomBackGesture: NSObject, UIGestureRecognizerDelegate {
  private static var installed: [ObjectIdentifier: BloomBackGesture] = [:]

  private weak var navigation: UINavigationController?
  /// The own back of each screen that has one, by its view controller.
  private var ownBacks: [ObjectIdentifier: @MainActor () -> Void] = [:]
  private let edge = UIScreenEdgePanGestureRecognizer()

  /// The one of `navigation`, made and attached the first time; its pop gestures' delegate is set again each time (SwiftUI may
  /// replace it as it updates the stack).
  static func attach(to navigation: UINavigationController) -> BloomBackGesture {
    installed = installed.filter { $0.value.navigation != nil }
    let gesture = installed[ObjectIdentifier(navigation)] ?? {
      let made = BloomBackGesture(navigation)
      installed[ObjectIdentifier(navigation)] = made
      return made
    }()
    gesture.claim()
    return gesture
  }

  private init(_ navigation: UINavigationController) {
    self.navigation = navigation
    super.init()
    edge.edges = UIApplication.shared.userInterfaceLayoutDirection == .rightToLeft ? .right : .left
    edge.addTarget(self, action: #selector(edgeMoved(_:)))
    edge.delegate = self
    navigation.view.addGestureRecognizer(edge)
  }

  private func claim() {
    guard let navigation else { return }
    if navigation.interactivePopGestureRecognizer?.delegate !== self { navigation.interactivePopGestureRecognizer?.delegate = self }
    if #available(iOS 26.0, *), navigation.interactiveContentPopGestureRecognizer?.delegate !== self {
      navigation.interactiveContentPopGestureRecognizer?.delegate = self
    }
  }

  func setOwnBack(_ action: (@MainActor () -> Void)?, for screen: UIViewController) {
    ownBacks[ObjectIdentifier(screen)] = action
  }

  private var swipe: BloomBackSwipe {
    guard let navigation else { return .none }
    let ownBack = navigation.topViewController.map { ownBacks[ObjectIdentifier($0)] != nil } ?? false
    return bloomBackSwipe(depth: navigation.viewControllers.count, ownBack: ownBack, transitioning: navigation.transitionCoordinator != nil)
  }

  func gestureRecognizerShouldBegin(_ recognizer: UIGestureRecognizer) -> Bool {
    recognizer === edge ? swipe == .own : swipe == .pop
  }

  /// A canvas can pan freely inside the screen. At the leading edge, let the
  /// system's interactive pop decide before a child drag takes the gesture.
  func gestureRecognizer(_ recognizer: UIGestureRecognizer, shouldBeRequiredToFailBy other: UIGestureRecognizer) -> Bool {
    guard let navigation, recognizer === navigation.interactivePopGestureRecognizer else { return false }
    return other.view?.isDescendant(of: navigation.view) == true && other.view !== navigation.view
  }

  @objc private func edgeMoved(_ recognizer: UIScreenEdgePanGestureRecognizer) {
    guard recognizer.state == .ended, let view = recognizer.view, let top = navigation?.topViewController else { return }
    let sign: CGFloat = edge.edges == .right ? -1 : 1
    let translation = Double(recognizer.translation(in: view).x * sign)
    let velocity = Double(recognizer.velocity(in: view).x * sign)
    if bloomBackSwipeCommits(translation: translation, velocity: velocity, width: Double(view.bounds.width)) {
      ownBacks[ObjectIdentifier(top)]?()
    }
  }
}

/// Drawn behind a stack's screens: finds the screen's navigation controller once on screen and attaches the back swipe to it,
/// registering the screen's own back (`ownBack`, `.onBack`) when it has one.
struct BloomBackGestureProbe: UIViewRepresentable {
  let ownBack: (@MainActor () -> Void)?

  init(ownBack: (@MainActor () -> Void)? = nil) { self.ownBack = ownBack }

  func makeUIView(context: Context) -> ProbeView {
    let view = ProbeView()
    view.isUserInteractionEnabled = false
    view.ownBack = ownBack
    return view
  }

  func updateUIView(_ view: ProbeView, context: Context) {
    view.ownBack = ownBack
    view.attach()
  }

  static func dismantleUIView(_ view: ProbeView, coordinator: ()) { view.detach() }

  final class ProbeView: UIView {
    var ownBack: (@MainActor () -> Void)?
    private weak var screen: UIViewController?
    private weak var gesture: BloomBackGesture?
    /// Whether it registered an own back (a probe with none never clears another's).
    private var registered = false

    override func didMoveToWindow() {
      super.didMoveToWindow()
      attach()
    }

    func attach() {
      guard window != nil, let (navigation, screen) = locate() else { return }
      let gesture = BloomBackGesture.attach(to: navigation)
      if let before = self.screen, before !== screen, registered { self.gesture?.setOwnBack(nil, for: before) }
      self.screen = screen
      self.gesture = gesture
      if let ownBack {
        gesture.setOwnBack(ownBack, for: screen)
        registered = true
      } else if registered {
        gesture.setOwnBack(nil, for: screen)
        registered = false
      }
    }

    func detach() {
      if registered, let screen { gesture?.setOwnBack(nil, for: screen) }
      registered = false
    }

    /// The navigation controller and the screen of it (its direct child) this view is drawn in.
    private func locate() -> (UINavigationController, UIViewController)? {
      var responder: UIResponder? = next
      while let current = responder, !(current is UIViewController) { responder = current.next }
      guard var screen = responder as? UIViewController else { return nil }
      while let parent = screen.parent, !(parent is UINavigationController) { screen = parent }
      guard let navigation = screen.parent as? UINavigationController else { return nil }
      return (navigation, screen)
    }
  }
}

extension View {
  /// The stack's back swipe for this screen, with its own back when it has one.
  func bloomBackGesture(ownBack: (@MainActor () -> Void)? = nil) -> some View {
    background(BloomBackGestureProbe(ownBack: ownBack).allowsHitTesting(false).accessibilityHidden(true))
  }
}
#else
extension View {
  /// No stack swipe off UIKit.
  func bloomBackGesture(ownBack: (@MainActor () -> Void)? = nil) -> some View { self }
}
#endif
#endif
