// Two pieces of the standard library that live on BloomUI's types: Navigation.bloom's `Redirect(to:)` (a screen that is only an
// address: once it has appeared, the route its path names takes its place in the stack, as expo-router's `Redirect` does) and
// Video.bloom's `VideoPlayer.keepAlive(_:onSuperseded:)` (a player the shell's media dock holds while its page is away).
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

// MARK: - VideoPlayer.keepAlive

/// The players kept alive (`keepAlive(true)`) and what each is told when another video with its sound starts.
@MainActor
enum BloomKeptVideos {
  struct Entry {
    weak var player: VideoPlayer?
    let superseded: () -> Void
  }

  static var entries: [ObjectIdentifier: Entry] = [:]

  /// Whether `player` is kept alive.
  static func isKept(_ player: VideoPlayer) -> Bool { entries[ObjectIdentifier(player)]?.player != nil }

  /// `player` starting: the kept players that are playing are told they are superseded, unless it is kept itself or a muted loop
  /// (a feed's preview). The player's own `play()` calls it.
  static func starting(_ player: VideoPlayer) {
    entries = entries.filter { $0.value.player != nil }
    if isKept(player) || (player.isMuted && player.loops) { return }
    for entry in entries.values {
      if let other = entry.player, other !== player, other.isPlaying { entry.superseded() }
    }
  }
}

extension VideoPlayer {
  /// Keeps it playing as the reader moves through the app (the shell's media dock holds its picture while its page is away):
  /// `onSuperseded` runs when another video starts with its sound while this one plays (a muted loop does not).
  /// `keepAlive(false)` makes it an ordinary player again.
  public func keepAlive(_ on: Bool, onSuperseded: @escaping () -> Void = {}) {
    if on {
      BloomKeptVideos.entries[ObjectIdentifier(self)] = BloomKeptVideos.Entry(player: self, superseded: onSuperseded)
    } else {
      BloomKeptVideos.entries.removeValue(forKey: ObjectIdentifier(self))
    }
  }

  /// Whether it is kept alive (`keepAlive(true)`).
  public var isKeptAlive: Bool { BloomKeptVideos.isKept(self) }
}
#endif
