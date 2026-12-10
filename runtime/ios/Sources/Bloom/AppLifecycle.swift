// Bloom (stdlib/Bloom/AppLifecycle.bloom): whether the app is in front (UIKit's application notifications, read by name so the module
// stays Foundation's) and the network it is on (Network's path monitor: the interface, whether it is expensive or constrained).
import Foundation
#if canImport(Network)
import Network
#endif

private let foreground = Locked(true)

private func observeNotifications(_ names: [String], _ action: @escaping @Sendable (String) -> Void) -> () -> Void {
  let center = NotificationCenter.default
  let tokens = names.map { name in
    center.addObserver(forName: Notification.Name(name), object: nil, queue: .main) { _ in action(name) }
  }
  return { for token in tokens { center.removeObserver(token) } }
}

private let becameActive = "UIApplicationDidBecomeActiveNotification"
private let resignedActive = "UIApplicationDidEnterBackgroundNotification"

public enum AppLifecycle {
  /// Whether the app is in front now.
  public static var isForeground: Bool { foreground.withLock { $0 } }

  /// Calls `action` with `true` each time the app comes to the front and `false` each time it leaves it, from now on; returns the call
  /// that stops it.
  @discardableResult
  public static func onChange(_ action: @escaping @MainActor (Bool) -> Void) -> () -> Void {
    observeNotifications([becameActive, resignedActive]) { name in
      let front = name == becameActive
      foreground.withLock { $0 = front }
      MainActor.assumeIsolated { action(front) }
    }
  }

  /// Calls `action` each time the app comes back to the front, from now on; returns the call that stops it.
  @discardableResult
  public static func onForeground(_ action: @escaping @MainActor () -> Void) -> () -> Void {
    onChange { front in if front { action() } }
  }
}

/// The kind of link the device reaches the network by.
public enum NetworkKind: String, Sendable, Equatable, Hashable {
  case wifi
  case cellular
  case ethernet
  case offline
  case unknown
}

private struct NetworkState: Sendable {
  var kind: NetworkKind = .unknown
  var metered = false
  var online = true
}

private let network = Locked(NetworkState())
private let networkListeners = Locked<[UUID: @Sendable () -> Void]>([:])

#if canImport(Network)
private let monitor: NWPathMonitor = {
  let m = NWPathMonitor()
  m.pathUpdateHandler = { path in
    var state = NetworkState()
    state.online = path.status == .satisfied
    if !state.online {
      state.kind = .offline
    } else if path.usesInterfaceType(.wifi) {
      state.kind = .wifi
    } else if path.usesInterfaceType(.cellular) {
      state.kind = .cellular
    } else if path.usesInterfaceType(.wiredEthernet) {
      state.kind = .ethernet
    }
    state.metered = path.isExpensive || path.isConstrained || state.kind == .cellular
    network.withLock { $0 = state }
    let listeners = networkListeners.withLock { Array($0.values) }
    DispatchQueue.main.async { for listener in listeners { listener() } }
  }
  m.start(queue: DispatchQueue(label: "bloom.network"))
  return m
}()
#endif

private func readNetwork() -> NetworkState {
  #if canImport(Network)
  _ = monitor
  #endif
  return network.withLock { $0 }
}

/// The device's network now, for work that costs the person data.
public enum NetworkStatus {
  /// The link the device uses now.
  public static var kind: NetworkKind { readNetwork().kind }
  /// Whether data costs the person now (cellular, an expensive or a constrained network); an unknown link is not metered.
  public static var isMetered: Bool { readNetwork().metered }
  /// Whether the device has a network at all.
  public static var isOnline: Bool { readNetwork().online }

  /// Calls `action` each time the network changes, from now on; returns the call that stops it.
  @discardableResult
  public static func onChange(_ action: @escaping @MainActor () -> Void) -> () -> Void {
    _ = readNetwork()
    let id = UUID()
    networkListeners.withLock { $0[id] = { MainActor.assumeIsolated { action() } } }
    return { networkListeners.withLock { $0[id] = nil } }
  }
}
