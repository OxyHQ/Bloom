// The appearance the person chose, light, dark or the system's, kept across launches: `Bloom/Appearance.bloom` of the standard library, for the SwiftUI runtime (it names
// `Tokens.ColorScopeMode`, which BloomUI holds). Read it through a property (`private let appearance = Appearance.shared`) and give its `scheme` to `.colorScope(…)`.
#if canImport(SwiftUI)
import Observation
import Bloom

/// What the person chose: the system's scheme, or one of their own.
public enum AppearanceMode: String, Sendable {
  case system
  case light
  case dark
}

/// Read and changed on the main actor, where the views that draw it run (`shared` is one value for the whole app).
@MainActor
@Observable
public final class Appearance {
  /// The app's one appearance, read from what the person chose last time.
  public static let shared = Appearance(store: KeyValueStore(name: "bloom.appearance"))

  private let store: KeyValueStore

  /// The person's choice; `system` until they make one.
  public private(set) var mode: AppearanceMode = .system

  public init(store: KeyValueStore) {
    self.store = store
    switch store.string("mode") {
    case "light": mode = .light
    case "dark": mode = .dark
    default: mode = .system
    }
  }

  /// The scheme for `.colorScope(…)`: `nil` is the system's.
  public var scheme: Tokens.ColorScopeMode? {
    switch mode {
    case .light: .light
    case .dark: .dark
    case .system: nil
    }
  }

  /// Chooses a mode and keeps it.
  public func setMode(_ next: AppearanceMode) {
    mode = next
    store.set(next.rawValue, for: "mode")
  }

  /// Forgets the choice: the system's scheme again.
  public func reset() {
    mode = .system
    store.remove("mode")
  }
}
#endif
