// `.rotation3DEffect` on SwiftUI (`Turn3DEffect`, Modifiers.swift): the projection CSS's `perspective(p) rotate3d(…)` draws about
// the anchor, a positive turn about y taking the trailing edge away from the eye, and the angle the effect animates.
#if canImport(SwiftUI)
import SwiftUI
import XCTest
@testable import BloomUI

final class Turn3DEffectTests: XCTestCase {
  /// Where `point` of a view of `size` is drawn: the transform's row-vector product, divided by its w.
  private func project(_ m: CATransform3D, _ point: CGPoint) -> CGPoint {
    let x = point.x * m.m11 + point.y * m.m21 + m.m41
    let y = point.x * m.m12 + point.y * m.m22 + m.m42
    let w = point.x * m.m14 + point.y * m.m24 + m.m44
    return CGPoint(x: x / w, y: y / w)
  }

  private let size = CGSize(width: 400, height: 300)

  func testTheAnchorStaysWhereItIs() {
    let turn = Turn3DEffect(degrees: 48, axis: .init(x: 0, y: 1, z: 0), anchor: .center, perspective: 850)
    let centre = project(turn.transform(size: size), CGPoint(x: 200, y: 150))
    XCTAssertEqual(centre.x, 200, accuracy: 1e-9)
    XCTAssertEqual(centre.y, 150, accuracy: 1e-9)
  }

  func testAPositiveTurnAboutYTakesTheTrailingEdgeAwayFromTheEye() {
    // perspective(850px) rotateY(48deg) about the centre, as CSS draws it: the trailing edge recedes (it is drawn shorter and
    // nearer the centre than the leading edge comes out).
    let turn = Turn3DEffect(degrees: 48, axis: .init(x: 0, y: 1, z: 0), anchor: .center, perspective: 850)
    let m = turn.transform(size: size)
    let trailing = project(m, CGPoint(x: 400, y: 0))
    let leading = project(m, CGPoint(x: 0, y: 0))
    let c = cos(48 * Double.pi / 180)
    let s = sin(48 * Double.pi / 180)
    // CSS: x' = 200 · cos / (1 + 200 · sin / 850) from the centre, y' = −150 / (1 + 200 · sin / 850).
    XCTAssertEqual(trailing.x - 200, 200 * c / (1 + 200 * s / 850), accuracy: 1e-9)
    XCTAssertEqual(trailing.y - 150, -150 / (1 + 200 * s / 850), accuracy: 1e-9)
    XCTAssertEqual(200 - leading.x, 200 * c / (1 - 200 * s / 850), accuracy: 1e-9)
    XCTAssertLessThan(abs(trailing.y - 150), abs(leading.y - 150))
  }

  func testNoPerspectiveIsAFlatTurn() {
    let turn = Turn3DEffect(degrees: 60, axis: .init(x: 0, y: 1, z: 0), anchor: .leading, perspective: nil)
    let m = turn.transform(size: size)
    // About the leading edge: the trailing edge comes in to cos(60°) of the width, its height kept.
    let trailing = project(m, CGPoint(x: 400, y: 0))
    XCTAssertEqual(trailing.x, 200, accuracy: 1e-9)
    XCTAssertEqual(trailing.y, 0, accuracy: 1e-9)
  }

  func testTheAngleIsWhatAnAnimationMoves() {
    var turn = Turn3DEffect(degrees: 0, axis: .init(x: 0, y: 1, z: 0), anchor: .center, perspective: 850)
    turn.animatableData = -48
    XCTAssertEqual(turn.degrees, -48)
  }
}
#endif
