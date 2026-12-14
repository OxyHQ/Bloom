// The nested-press rule on SwiftUI (`docs/interaction-states.mdx`; the web's `inner-press.ts`, Compose's nested `clickable`s): a press on
// a control inside a pressable row or card (a Button, a Follow, a menu's trigger, a toggle, a view with a press of its own) is the
// control's alone, and the row's `.onPress`, `.link`, `NavigationLink` or list row press neither runs nor looks pressed for it.
//
// SwiftUI gives a tap to the innermost Button already. This file keeps the rest, in one place:
// - `bloomInertControl`: a control that takes no press now (disabled, busy) still takes the touch and does nothing with it. A disabled
//   Button let the tap fall through to the row's Button: a busy Follow in Search's person row opened the profile.
// - `BloomPressScope`: each Bloom press tells the press around it while it is held, and a press with one held inside it does not draw its
//   own pressed look (the row's fill, its fade, its wash).
// - `bloomControlFrame` / `BloomControlFrames`: every Bloom control says where it is, so the one press drawn by UIKit (a row's tap with a
//   hold, `BloomTouchPress`, laid over its content) lets a touch on a control through to it instead of taking it.
#if canImport(SwiftUI)
import SwiftUI

/// The presses held inside one press: an inner press counts itself in while held and out once released or gone.
@MainActor final class BloomPressScope: ObservableObject {
  @Published var held = 0
}

private struct BloomPressScopeKey: EnvironmentKey {
  static let defaultValue: BloomPressScope? = nil
}

extension EnvironmentValues {
  /// The press around this view: the one this view's own press tells it is held.
  var bloomPressScope: BloomPressScope? {
    get { self[BloomPressScopeKey.self] }
    set { self[BloomPressScopeKey.self] = newValue }
  }
}

/// Tells the press around the view (`bloomPressScope`) while `pressed`, once per change, and takes it back when the view leaves.
struct BloomReportPress: ViewModifier {
  let pressed: Bool
  @Environment(\.bloomPressScope) private var outer
  @State private var reported = false

  func body(content: Content) -> some View {
    content
      .onChange(of: pressed, initial: true) { _, now in report(now) }
      .onDisappear { report(false) }
  }

  private func report(_ now: Bool) {
    guard now != reported, let outer else { return }
    reported = now
    outer.held = max(0, outer.held + (now ? 1 : -1))
  }
}

/// A Bloom press around `label`: the label sees this press as the one around it, and `content` is told whether a press inside is held
/// (then this one draws no pressed look of its own).
struct BloomPressScopeHost<Label: View, Content: View>: View {
  let label: Label
  let content: @MainActor (_ label: AnyView, _ innerHeld: Bool) -> Content
  @StateObject private var scope = BloomPressScope()

  var body: some View {
    content(AnyView(label.environment(\.bloomPressScope, scope)), scope.held > 0)
  }
}

/// Where the Bloom controls inside a view are (their bounds), for a press UIKit draws over the view to let their touches through.
struct BloomControlFrames: PreferenceKey {
  static var defaultValue: [Anchor<CGRect>] { [] }
  static func reduce(value: inout [Anchor<CGRect>], nextValue: () -> [Anchor<CGRect>]) { value.append(contentsOf: nextValue()) }
}

extension View {
  /// This view is a control (while `on`): a press laid over a row it is in lets a touch on it through (`BloomControlFrames`).
  func bloomControlFrame(_ on: Bool = true) -> some View {
    transformAnchorPreference(key: BloomControlFrames.self, value: .bounds) { frames, bounds in
      if on { frames.append(bounds) }
    }
  }

  /// A control that takes no press now (`inert`: disabled, busy) still takes the touch, and does nothing with it: the row around it
  /// does not run. Written outside the control's `.disabled`, whose environment would turn this tap off too.
  func bloomInertControl(_ inert: Bool) -> some View {
    gesture(TapGesture().onEnded {}, including: inert ? .all : .subviews)
  }
}
#endif
