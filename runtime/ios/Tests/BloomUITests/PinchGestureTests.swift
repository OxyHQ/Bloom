#if canImport(SwiftUI)
import SwiftUI
import Testing
@testable import BloomUI

@MainActor @Test func aPinchReportsItsFirstPointOnceEvenWhenRotationStartsFirst() {
  var origins: [CGPoint] = []
  let began: @MainActor ((x: Double, y: Double)) -> Void = { p in
    origins.append(CGPoint(x: p.x, y: p.y))
  }
  let origin = CGPoint(x: 6.5, y: 90)
  let next = CGPoint(x: 35, y: 15)
  let time = Date()
  var progress = PinchProgress()
  progress.update(start: origin, magnification: nil, rotation: -10, at: time, began: began)
  #expect(origins == [origin])
  #expect(progress.value.scale == 1)
  progress.update(start: next, magnification: 2, rotation: nil, at: time.addingTimeInterval(0.5), began: began)
  #expect(origins == [origin])
  #expect(progress.value.scale == 2)
  #expect(progress.value.velocity == 2)
  #expect(progress.value.rotation == -10)
  progress = PinchProgress()
  progress.update(start: next, magnification: 1.25, rotation: nil, at: time, began: began)
  #expect(origins == [origin, next])
  #expect(progress.value.velocity == 0)
  #expect(progress.value.rotation == 0)

  // Match the compiler's grouped, standalone and existing modifier forms.
  _ = SwiftUI.Color.clear.bloomOnPinchBegan(began, onChange: { _ in }, onEnded: { _ in })
  _ = SwiftUI.Color.clear.bloomOnPinchBegan(began)
  _ = SwiftUI.Color.clear.bloomPinch { _ in }.bloomOnPinchEnded { _ in }
}
#endif
