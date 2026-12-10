// Bloom (stdlib/Bloom/Navigation.bloom): `present(route)` and `complete(value)`, a screen opened for a result. `present` pushes the
// route (its sheet when the stack lists it so) and waits; `complete(value)` inside that screen closes it and hands `value` back; a
// `dismiss()` while one waits hands back nothing.
#if canImport(SwiftUI)
import SwiftUI

/// The presentations waiting for their screen's value, the newest last.
@MainActor enum BloomPresentations {
  static var waiting: [CheckedContinuation<Any?, Never>] = []

  static func finish(_ value: Any?) {
    guard let last = waiting.popLast() else { return }
    // The value goes back to the same actor that waits for it (the main one).
    nonisolated(unsafe) let handed = value
    last.resume(returning: handed)
  }
}

/// Presents `route` and returns the value its screen completes with, or nil once it goes another way.
@MainActor public func present<R: Hashable, T>(_ route: R) async -> T? {
  let value = await withCheckedContinuation { (done: CheckedContinuation<Any?, Never>) in
    BloomPresentations.waiting.append(done)
    push(route)
  }
  return value as? T
}

/// Closes the screen opened with `present(route)`, whose `present` returns `value`; with none open it is `dismiss()`.
@MainActor public func complete<T>(_ value: T) {
  let pending = !BloomPresentations.waiting.isEmpty
  BloomRouter.current?.back()
  if pending { BloomPresentations.finish(value) }
}

/// Whether `dismiss()` has somewhere to go back to.
@MainActor public func canDismiss() -> Bool { BloomRouter.current != nil }
#endif
