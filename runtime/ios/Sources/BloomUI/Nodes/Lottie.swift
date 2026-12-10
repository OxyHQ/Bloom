// `Lottie(source)` on SwiftUI: still for now. Its `.fallback` (a sticker's still picture) is what it draws, in a square unless its frame
// says; nothing is loaded. The animation itself waits for lottie-ios (a Swift package the runtime does not link yet); the DOM's
// `lottie.ts` and Android's `Lottie.kt` play it. Its options are taken, so a program written for the other platforms builds here.
#if canImport(SwiftUI)
import SwiftUI

public struct Lottie: View {
  let source: String
  var looping = false
  var rate = 1.0
  var plays = true
  var held = false
  var still: AnyView? = nil
  var silent = false

  public init(_ source: String) { self.source = source }

  public func loop() -> Lottie { var v = self; v.looping = true; return v }
  public func speed(_ value: Double) -> Lottie { var v = self; v.rate = value; return v }
  public func autoplay(_ on: Bool = true) -> Lottie { var v = self; v.plays = on; return v }
  public func paused(_ on: Bool = true) -> Lottie { var v = self; v.held = on; return v }
  public func fallback<V: View>(_ view: V) -> Lottie { var v = self; v.still = AnyView(view); return v }
  public func decorative() -> Lottie { var v = self; v.silent = true; return v }

  public var body: some View {
    ZStack {
      if let still { still }
    }
    .aspectRatio(1, contentMode: .fit)
    .accessibilityHidden(silent)
  }
}
#endif
