// Bloom (I/O): Haptics.bloom on iOS: a short tap of the Taptic Engine the program asks for (UIKit's feedback generators, the
// equivalents of Android's predefined effects: selection is the tick, light/medium/heavy the impacts). Nothing where there is no
// UIKit (macOS, a test). `Haptics.isEnabled` is the app's switch, as on every platform.
import Foundation

#if canImport(UIKit)
import UIKit
#endif

/// How firm an `impact` is.
public enum HapticImpact: Sendable, Hashable, CaseIterable {
  case light
  case medium
  case heavy
}

/// The vibration motor's short effects.
public struct Haptics: Sendable {
  /// Starts from the person's kept choice (`HapticsPreference`, `bloom.haptics`), true when there is none.
  private static let enabled = Locked(KeyValueStore(name: "bloom.haptics").bool("enabled") ?? true)

  /// Whether presses can vibrate on this platform: the Taptic Engine on iOS, nothing elsewhere (macOS, a test).
  public static var isAvailable: Bool {
    #if canImport(UIKit) && os(iOS)
    true
    #else
    false
    #endif
  }

  /// The app's switch for every call here (its own vibration preference): false makes each a no-op. Set it with `setEnabled`. It
  /// starts from the person's kept choice (`HapticsPreference`), true when there is none.
  public static var isEnabled: Bool {
    get { enabled.withLock { $0 } }
    set { enabled.withLock { $0 = newValue } }
  }

  /// Turns every call here on or off (the app's vibration preference, read at launch and when the person changes it).
  public static func setEnabled(_ on: Bool) { isEnabled = on }

  /// The lightest tick, for a selection changing or a snap.
  public static func selection() {
    if isEnabled { play("selection") }
  }

  /// A knock, for something landing (`.light`), crossing a line it acts on (`.medium`) or a heavy action (`.heavy`).
  public static func impact(_ style: HapticImpact = .light) {
    if !isEnabled { return }
    switch style {
    case .light: play("light")
    case .medium: play("medium")
    case .heavy: play("heavy")
    }
  }

  /// The effect Android's `hapticPlay` names, played by the matching generator.
  static func play(_ effect: String) {
    #if canImport(UIKit) && os(iOS)
    bloomOnMain {
      switch effect {
      case "selection": UISelectionFeedbackGenerator().selectionChanged()
      case "medium": UIImpactFeedbackGenerator(style: .medium).impactOccurred()
      case "heavy": UIImpactFeedbackGenerator(style: .heavy).impactOccurred()
      default: UIImpactFeedbackGenerator(style: .light).impactOccurred()
      }
    }
    #endif
  }
}
