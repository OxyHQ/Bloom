// Bloom (stdlib/Bloom/Dialogs.bloom): `confirm`, `alert` and `choose`, the system's own alert over the app (UIKit's alert
// controller, as Android's AlertDialog and the web's dialog), awaited until the person answers. The emitter writes them
// `BloomUI.confirm(…)`: inside a view, SwiftUI's `alert` modifier would be the name's first meaning.
#if canImport(SwiftUI)
import SwiftUI
#if canImport(UIKit)
import UIKit
#endif

/// Which button of `choose` the person pressed.
public enum DialogChoice: Sendable, Equatable {
  case confirm
  case alternate
  case cancel
}

#if canImport(UIKit)
/// The controller in front: where an alert is presented.
@MainActor private func bloomFrontController() -> UIViewController? {
  let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
  let window = scenes.flatMap(\.windows).first(where: \.isKeyWindow) ?? scenes.first?.windows.first
  var front = window?.rootViewController
  while let next = front?.presentedViewController { front = next }
  return front
}

@MainActor private func present(
  _ title: String, _ message: String?, _ actions: [(String, UIAlertAction.Style, DialogChoice)]
) async -> DialogChoice {
  guard let front = bloomFrontController() else { return .cancel }
  return await withCheckedContinuation { done in
    let controller = UIAlertController(title: title, message: message, preferredStyle: .alert)
    for (label, style, choice) in actions {
      controller.addAction(UIAlertAction(title: label, style: style) { _ in done.resume(returning: choice) })
    }
    front.present(controller, animated: true)
  }
}
#endif

/// Asks `title` (and `message`) with a confirm and a cancel button; true when confirmed. `destructive` paints the confirm red.
@MainActor public func confirm(
  title: String, message: String? = nil, confirmLabel: String? = nil, cancelLabel: String? = nil, destructive: Bool = false
) async -> Bool {
  #if canImport(UIKit)
  let answer = await present(title, message, [
    (cancelLabel ?? "Cancel", .cancel, .cancel),
    (confirmLabel ?? "OK", destructive ? .destructive : .default, .confirm),
  ])
  return answer == .confirm
  #else
  return false
  #endif
}

/// Tells `title` (and `message`) with one OK button, returning once it is pressed.
@MainActor public func alert(title: String, message: String? = nil) async {
  #if canImport(UIKit)
  _ = await present(title, message, [("OK", .default, .confirm)])
  #endif
}

/// Asks between two answers and a cancel.
@MainActor public func choose(
  title: String, message: String? = nil, confirmLabel: String, alternateLabel: String, cancelLabel: String? = nil,
  destructiveAlternate: Bool = false, destructiveConfirm: Bool = false
) async -> DialogChoice {
  #if canImport(UIKit)
  return await present(title, message, [
    (confirmLabel, destructiveConfirm ? .destructive : .default, .confirm),
    (alternateLabel, destructiveAlternate ? .destructive : .default, .alternate),
    (cancelLabel ?? "Cancel", .cancel, .cancel),
  ])
  #else
  return .cancel
  #endif
}
#endif
