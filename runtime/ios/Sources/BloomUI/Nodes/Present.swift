// Bloom (stdlib/Bloom/Navigation.bloom): `present(route)` and `complete(value)`, a screen opened for a result. `present` pushes the
// route (its sheet when the stack lists it so) and waits; `complete(value)` inside that screen closes it (and anything over it) and
// hands `value` back. A presented screen that goes any other way hands back nothing, as Android's (`RouteEntry.presented`) and the
// web's do: the system's back swipe or the sheet's drag down (both write the router's state), `dismiss()`, a replace, an address
// that opens a tab or the root.
#if canImport(SwiftUI)
import SwiftUI

/// The presentations waiting for their screen's value, the newest last: each is bound to its screen's place in its router (a
/// stack entry, or the sheet), and is answered with nothing once that place no longer holds its route.
@MainActor enum BloomPresentations {
  enum Place: Equatable {
    /// The `depth`-th screen pushed over tab `tab`'s root (1 the first), showing `route`.
    case pushed(tab: Int, depth: Int, route: AnyHashable)
    /// The router's sheet, showing `route`.
    case sheet(AnyHashable)
  }

  struct Entry {
    let id: Int
    weak var router: BloomRouter?
    let place: Place
    let done: CheckedContinuation<Any?, Never>
  }

  static var open: [Entry] = []
  private static var made = 0

  /// Whether `place` still shows its route in `router`.
  static func shows(_ place: Place, in router: BloomRouter) -> Bool {
    switch place {
    case .sheet(let route):
      return router.sheet == route
    case .pushed(let tab, let depth, let route):
      let path = router.paths[tab] ?? []
      return path.count >= depth && path[depth - 1] == route
    }
  }

  /// The presentation `router` just opened over `before` (its sheet, else its selected stack's new top), none when it showed the
  /// route without opening a screen (a tab chosen, the root).
  static func opened(by router: BloomRouter, before: (sheet: AnyHashable?, depth: Int)) -> Place? {
    if let sheet = router.sheet, sheet != before.sheet { return .sheet(sheet) }
    let path = router.paths[router.selected] ?? []
    guard path.count > before.depth, let top = path.last else { return nil }
    return .pushed(tab: router.selected, depth: path.count, route: top)
  }

  static func register(_ router: BloomRouter, _ place: Place, _ done: CheckedContinuation<Any?, Never>) {
    made += 1
    open.append(Entry(id: made, router: router, place: place, done: done))
  }

  /// `router` changed: each of its presentations whose screen is gone is answered with nothing.
  static func settle(_ router: BloomRouter) {
    let gone = open.filter { $0.router === router && !shows($0.place, in: router) }
    if gone.isEmpty { return }
    open.removeAll { entry in gone.contains { $0.id == entry.id } }
    for entry in gone { entry.done.resume(returning: nil) }
  }

  /// Answers `entry` with `value`.
  static func answer(_ entry: Entry, _ value: Any?) {
    open.removeAll { $0.id == entry.id }
    // The value goes back to the same actor that waits for it (the main one).
    nonisolated(unsafe) let handed = value
    entry.done.resume(returning: handed)
  }
}

/// Presents `route` and returns the value its screen completes with, or nil once it goes another way.
@MainActor public func present<R: Hashable, T>(_ route: R) async -> T? {
  guard let router = BloomRouter.current else { return nil }
  let value = await withCheckedContinuation { (done: CheckedContinuation<Any?, Never>) in
    let before = (sheet: router.sheet, depth: router.paths[router.selected]?.count ?? 0)
    router.push(AnyHashable(route))
    if let place = BloomPresentations.opened(by: router, before: before) {
      BloomPresentations.register(router, place, done)
    } else {
      done.resume(returning: nil)
    }
  }
  return value as? T
}

/// Closes the screen opened with `present(route)` (and anything pushed over it), whose `present` returns `value`; with none open
/// it is `dismiss()`.
@MainActor public func complete<T>(_ value: T) {
  guard let entry = BloomPresentations.open.last(where: { $0.router != nil }), let router = entry.router else {
    dismiss()
    return
  }
  BloomPresentations.answer(entry, value)
  switch entry.place {
  case .sheet:
    router.sheet = nil
  case .pushed(let tab, let depth, _):
    router.paths[tab] = Array((router.paths[tab] ?? []).prefix(depth - 1))
  }
}

/// Whether `dismiss()` has somewhere to go back to: the sheet, a screen under this one, or a tab other than the first.
@MainActor public func canDismiss() -> Bool { BloomRouter.current?.canGoBack ?? false }
#endif
