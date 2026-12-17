// Whether presses vibrate, as the person chose it, kept across launches: `Bloom/Haptics.bloom`'s `HapticsPreference` of the standard
// library, for the SwiftUI runtime (observed, as `Appearance` is). Read it through a property
// (`private let haptics = HapticsPreference.shared`) and write `setEnabled`, which keeps the choice and sets `Haptics.isEnabled`.
#if canImport(SwiftUI)
import Observation
import Bloom

/// Read and changed on the main actor, where the views that draw it run (`shared` is one value for the whole app).
@MainActor
@Observable
public final class HapticsPreference {
  /// The app's one preference, read from what the person chose last time.
  public static let shared = HapticsPreference(store: KeyValueStore(name: "bloom.haptics"))

  private let store: KeyValueStore

  /// The person's choice; true until they make one.
  public private(set) var enabled: Bool = true

  public init(store: KeyValueStore) {
    self.store = store
    enabled = store.bool("enabled") ?? true
  }

  /// Chooses whether presses vibrate, keeps it, and applies it at once (`Haptics.isEnabled`).
  public func setEnabled(_ on: Bool) {
    enabled = on
    store.setBool(on, for: "enabled")
    Haptics.setEnabled(on)
  }

  /// Forgets the choice: presses vibrate again.
  public func reset() {
    enabled = true
    store.remove("enabled")
    Haptics.setEnabled(true)
  }
}
#endif
