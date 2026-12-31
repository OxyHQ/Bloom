#if canImport(SwiftUI)
import Foundation
import SwiftUI
import XCTest
@testable import BloomUI

/// The pure numbers of the chat's nodes: the welcome deck's motion, a message's photos, the typing dots, the facepile's bubbles, the
/// avatar's presets, paint, files and clock, and the ambient field's drift.
final class ChatNodesTests: XCTestCase {
  // MARK: SuggestionStack

  func testTheDeckOpensOverTheFirstCardsChangeInHeight() {
    let m = BloomDeckMotion.stack(coverTop: 400, clearance: 110, firstHeight: 296, cover: 72)
    XCTAssertEqual(m.stop, 290)
    XCTAssertEqual(m.unfold, 190.4, accuracy: 0.001)
    // A short card still unfolds over 64, a tall one over 224 at most, and never past the stop.
    XCTAssertEqual(BloomDeckMotion.stack(coverTop: 400, clearance: 110, firstHeight: 80, cover: 72).unfold, 64)
    XCTAssertEqual(BloomDeckMotion.stack(coverTop: 400, clearance: 110, firstHeight: 900, cover: 72).unfold, 224)
    XCTAssertEqual(BloomDeckMotion.stack(coverTop: 100, clearance: 110, firstHeight: 296, cover: 72).stop, 1)
  }

  func testReducedMotionStepsTheOpeningAtItsHalf() {
    XCTAssertEqual(BloomDeckMotion.unfoldAt(50, unfold: 200, reduced: false), 0.25)
    XCTAssertEqual(BloomDeckMotion.unfoldAt(99, unfold: 200, reduced: true), 0)
    XCTAssertEqual(BloomDeckMotion.unfoldAt(100, unfold: 200, reduced: true), 1)
    XCTAssertEqual(BloomDeckMotion.unfoldAt(-10, unfold: 200, reduced: false), 0)
  }

  func testACardsCoverAndDetailAlwaysAddUpToOne() {
    for step in 0...20 {
      let t = CGFloat(step) / 20
      let detail = BloomDeckMotion.detailAt(t)
      XCTAssertEqual(detail + (1 - detail), 1)
      XCTAssert((0...1).contains(detail))
    }
    XCTAssertEqual(BloomDeckMotion.detailAt(0.22), 0)
    XCTAssertEqual(BloomDeckMotion.detailAt(0.48), 1)
  }

  func testOnlyTwoEdgesShowAtRest() {
    XCTAssertEqual(BloomDeckMotion.restingTop(0), 0)
    XCTAssertEqual(BloomDeckMotion.restingTop(1), 6)
    XCTAssertEqual(BloomDeckMotion.restingTop(5), 12)
    XCTAssertEqual(BloomDeckMotion.coveredTop(0, t: 0, cover: 72), 0)
    XCTAssertEqual(BloomDeckMotion.coveredTop(1, t: 0, cover: 72), 66)
    XCTAssertEqual(BloomDeckMotion.coveredTop(3, t: 0, cover: 72), 72)
    XCTAssertEqual(BloomDeckMotion.coveredTop(1, t: 1, cover: 72), 0)
  }

  func testAReleaseRestsOnAnEndOfTheOpening() {
    XCTAssertEqual(BloomDeckMotion.snapTarget(10, velocity: 200, stop: 300), 300)
    XCTAssertEqual(BloomDeckMotion.snapTarget(290, velocity: -200, stop: 300), 0)
    XCTAssertEqual(BloomDeckMotion.snapTarget(160, velocity: 0, stop: 300), 300)
    XCTAssertEqual(BloomDeckMotion.snapTarget(140, velocity: 0, stop: 300), 0)
    XCTAssertEqual(BloomDeckMotion.snapTarget(140, velocity: 100, stop: 300), 300)
    XCTAssertEqual(BloomDeckMotion.snapTarget(140, velocity: 100, stop: 0), 0)
    XCTAssertTrue(BloomDeckMotion.flingIsFree(300, landing: 900, stop: 300))
    XCTAssertFalse(BloomDeckMotion.flingIsFree(300, landing: 100, stop: 300))
    XCTAssertFalse(BloomDeckMotion.flingIsFree(100, landing: 900, stop: 300))
  }

  func testTheDecksPhaseFollowsTheScroll() {
    XCTAssertEqual(BloomDeckMotion.phase(0, stop: 300, progress: 0), 0)
    XCTAssertEqual(BloomDeckMotion.phase(100, stop: 300, progress: 0.5), 1)
    XCTAssertEqual(BloomDeckMotion.phase(200, stop: 300, progress: 0.95), 2)
    XCTAssertEqual(BloomDeckMotion.phase(299.5, stop: 300, progress: 1), 3)
  }

  func testAdaptiveDeckFitsItsCoverAboveLandscapeSuggestions() {
    let small = BloomDeckMotion.placement(viewport: 160, heading: 60, cover: 72, adaptive: true)
    XCTAssertEqual(small.gap, 8)
    XCTAssertLessThanOrEqual(small.top + 60 + small.gap + 72 + 2 * BloomDeckMotion.plateOffset, 160)
    let tall = BloomDeckMotion.placement(viewport: 800, heading: 60, cover: 72, adaptive: true)
    XCTAssertEqual(tall.top, 312)
    XCTAssertEqual(tall.gap, BloomDeckMotion.headingGap)
  }

  func testTheFoldedDeckSitsAtTwoFifthsAndMakesRoomForTheKeyboard() {
    XCTAssertEqual(BloomDeckMotion.placement(viewport: 800, heading: 70, cover: 72, adaptive: false).top, 312)
    XCTAssertEqual(BloomDeckMotion.placement(viewport: 300, heading: 70, cover: 72, adaptive: false).top, 117)
    XCTAssertEqual(BloomDeckMotion.placement(viewport: 260, heading: 70, cover: 72, adaptive: false).top, 82)
    XCTAssertEqual(BloomDeckMotion.placement(viewport: 100, heading: 70, cover: 72, adaptive: false).top, 16)
    XCTAssertEqual(BloomDeckMotion.animatedCount(10, viewport: 800, cover: 72), 10)
    XCTAssertEqual(BloomDeckMotion.animatedCount(2, viewport: 0, cover: 72), 2)
    XCTAssertEqual(BloomDeckMotion.animatedCount(20, viewport: 0, cover: 72), 3)
    XCTAssertEqual(BloomDeckMotion.keyboardOffset(top: 312, viewport: 800, header: 110, footer: 80, deck: 190, restingInset: 0,
                                                  keyboardHeight: 0, keyboardProgress: 0, unfolded: 0), 0)
    let lifted = BloomDeckMotion.keyboardOffset(top: 312, viewport: 800, header: 110, footer: 80, deck: 190, restingInset: 0,
                                                keyboardHeight: 300, keyboardProgress: 1, unfolded: 0)
    XCTAssertEqual(lifted, -142)
    XCTAssertEqual(BloomDeckMotion.keyboardOffset(top: 312, viewport: 800, header: 110, footer: 80, deck: 190, restingInset: 0,
                                                  keyboardHeight: 300, keyboardProgress: 1, unfolded: 1), 0)
  }

  func testADeckReadsAnAppsCardsByTheirFieldsNames() {
    struct Card { let id: String; let icon: String?; let title: String; let body: String; let actionLabel: String }
    let card = BloomDeckCard(reading: Card(id: "a", icon: nil, title: "T", body: "B", actionLabel: "Go"), index: 0)
    XCTAssertEqual(card, BloomDeckCard(id: "a", icon: "", title: "T", body: "B", action: "Go"))
  }

  // MARK: ImageMessage

  func testAPhotoFitsIntoTwoHundredSixtyByThreeHundredTwenty() {
    XCTAssertTrue(BloomMessageMedia.fit(aspectRatio: 1.4, maxWidth: 260, maxHeight: 320) == (260, 186))
    XCTAssertTrue(BloomMessageMedia.fit(aspectRatio: 0.5, maxWidth: 260, maxHeight: 320) == (160, 320))
    XCTAssertTrue(BloomMessageMedia.fit(aspectRatio: .nan, maxWidth: 260, maxHeight: 320) == (260, 260))
  }

  func testAnAlbumsCellsAddUpToItsFrame() {
    XCTAssertEqual(BloomMessageMedia.rows(2), [2])
    XCTAssertEqual(BloomMessageMedia.rows(5), [2, 3])
    XCTAssertEqual(BloomMessageMedia.rows(7), [2, 2, 3])
    let album = BloomMessageMedia.album(13, width: 260)
    XCTAssertEqual(album.cells.count, 10)
    XCTAssertEqual(album.overflow, 3)
    XCTAssertEqual(album.height, 244)
    for row in Dictionary(grouping: album.cells, by: \.top).values {
      XCTAssertEqual(row.map(\.width).reduce(0, +) + 2 * (row.count - 1), 260)
    }
    XCTAssertEqual(album.cells.first?.topLeft, 16)
    XCTAssertEqual(album.cells.first?.bottomLeft, 0)
    XCTAssertEqual(album.cells.last?.bottomRight, 16)
  }

  func testTheQuestionHugsHalfTheColumnAndItsBleed() {
    XCTAssertEqual(BloomWidthFractionLayout.cap(400, fraction: 0.5, extra: 6), 206)
    XCTAssertEqual(BloomWidthFractionLayout.cap(8, fraction: 0.5, extra: 6), 8)
    XCTAssertNil(BloomWidthFractionLayout.cap(nil, fraction: 0.5, extra: 6))
  }

  // MARK: TypingBubble

  func testTheTypingDotsRiseOneAfterTheOther() {
    XCTAssertEqual(TypingBubble.level(dot: 0, at: 0), 0.35)
    XCTAssertEqual(TypingBubble.level(dot: 0, at: 0.3), 1, accuracy: 1e-9)
    XCTAssertEqual(TypingBubble.level(dot: 1, at: 0.45), 1, accuracy: 1e-9)
    XCTAssertEqual(TypingBubble.level(dot: 2, at: 0.6), 1, accuracy: 1e-9)
    XCTAssertEqual(TypingBubble.level(dot: 0, at: 0.9), 0.35)
    XCTAssertEqual(TypingBubble.level(dot: 0, at: 1.5), 1, accuracy: 1e-9)
  }

  // MARK: AvatarGroup

  func testAConversationsBubblesSitInsideItsSide() {
    XCTAssertEqual(BloomAvatarGroupGeometry.conversation(1, size: 40, ring: 0), [BloomAvatarBubble(cx: 0.5, cy: 0.5, d: 1)])
    let two = BloomAvatarGroupGeometry.conversation(2, size: 40, ring: 2)
    XCTAssertEqual(two.count, 2)
    XCTAssertEqual(two[0].d * 40, 29)
    for b in BloomAvatarGroupGeometry.conversation(4, size: 80, ring: 2) {
      XCTAssertGreaterThanOrEqual(b.cx - b.d / 2, -1e-9)
      XCTAssertLessThanOrEqual(b.cx + b.d / 2, 1 + 1e-9)
    }
    for count in [5, 8, 20] {
      let cluster = BloomAvatarGroupGeometry.cluster(count)
      XCTAssertEqual(cluster.count, count)
      XCTAssertEqual(cluster, BloomAvatarGroupGeometry.cluster(count))
      for b in cluster {
        XCTAssertGreaterThanOrEqual(b.cx - b.d / 2, -1e-3)
        XCTAssertLessThanOrEqual(b.cy + b.d / 2, 1 + 1e-3)
      }
    }
  }

  func testAGroupShowsItsCapAndCountsTheRest() {
    XCTAssertTrue(BloomAvatarGroupGeometry.split(items: 8, layout: .stack, max: nil, total: nil, overflow: nil) == (5, 3))
    XCTAssertTrue(BloomAvatarGroupGeometry.split(items: 3, layout: .stack, max: 3, total: 40, overflow: nil) == (3, 37))
    XCTAssertTrue(BloomAvatarGroupGeometry.split(items: 6, layout: .conversation, max: nil, total: nil, overflow: nil) == (4, 0))
    XCTAssertTrue(BloomAvatarGroupGeometry.split(items: 6, layout: .conversation, max: nil, total: nil, overflow: .count) == (3, 3))
    XCTAssertTrue(BloomAvatarGroupGeometry.split(items: 2, layout: .stack, max: nil, total: nil, overflow: nil) == (2, 0))
    XCTAssertEqual(BloomAvatarGroupGeometry.ring(bubbles: 1, size: 80, cluster: false), 0)
    XCTAssertEqual(BloomAvatarGroupGeometry.ring(bubbles: 3, size: 80, cluster: false), 2)
    XCTAssertEqual(BloomAvatarGroupGeometry.ring(bubbles: 3, size: 36, cluster: false), 1.5)
    XCTAssertEqual(BloomAvatarGroupGeometry.ring(bubbles: 3, size: 36, cluster: true), 1)
  }

  func testAGroupReadsAnAppsFacesByTheirFieldsNames() {
    struct Face { let id: String; let name: String; let preset: String?; let accountColor: String; let eyeSpacing: Double? }
    let face = BloomAvatarGroupFace(reading: Face(id: "1", name: " Mira ", preset: "gus", accountColor: "violet", eyeSpacing: nil))
    XCTAssertEqual(face.id, "1")
    XCTAssertEqual(face.label, "Mira")
    XCTAssertTrue(face.isCharacter)
    XCTAssertEqual(face.character.accountColor, "violet")
    XCTAssertNil(face.character.eyeSpacing)
    struct Person { let id: String; let uri: String? }
    XCTAssertFalse(BloomAvatarGroupFace(reading: Person(id: "2", uri: nil)).isCharacter)
  }

  // MARK: AgentAvatar

  func testACharacterBuiltFromPartsIsThePresetWhoseLookTheyAre() {
    XCTAssertEqual(BloomAgentAvatarPresets.presetOf("gus", shape: nil, eyes: nil, eyewear: nil, eyeSpacing: nil), "gus")
    XCTAssertEqual(BloomAgentAvatarPresets.presetOf(nil, shape: "rounded_cube", eyes: "crescent_inset", eyewear: "tall_oval_frames",
                                                    eyeSpacing: nil), "blue_spectacles")
    XCTAssertEqual(BloomAgentAvatarPresets.presetOf("blue_beret", shape: nil, eyes: "oval", eyewear: nil, eyeSpacing: nil), "blue_beret")
    XCTAssertNil(BloomAgentAvatarPresets.presetOf(nil, shape: "rounded_cube", eyes: "oval", eyewear: "none", eyeSpacing: nil))
    XCTAssertNil(BloomAgentAvatarPresets.presetOf("gus", shape: nil, eyes: nil, eyewear: nil, eyeSpacing: 1.2))
  }

  func testABodyPaintIsLiftedToTheSkinFloor() {
    XCTAssertEqual(BloomAgentAvatarPresets.hex("#abc"), 0xAABBCC)
    XCTAssertEqual(BloomAgentAvatarPresets.hex(" #A25BFF "), 0xA25BFF)
    XCTAssertNil(BloomAgentAvatarPresets.hex("violet"))
    XCTAssertEqual(BloomAgentAvatarPresets.skin(0xFFCC38), 0xFFCC38)
    let lifted = BloomAgentAvatarPresets.skin(0x000000 | 0x0B2C72)
    XCTAssertNotEqual(lifted, 0x0B2C72)
    XCTAssertGreaterThan(BloomAgentAvatarPresets.luminance(lifted), BloomAgentAvatarPresets.luminance(0x0B2C72))
    XCTAssertEqual(BloomAgentAvatarPresets.contrast(0xFFFFFF, 0x000000), 21, accuracy: 0.01)
  }

  func testAnAvatarTakesItsSideOrTheSmallerSideOffered() {
    XCTAssertEqual(BloomAvatarSquareLayout.side(fixed: 36, proposal: ProposedViewSize(width: 80, height: 80)), 36)
    XCTAssertEqual(BloomAvatarSquareLayout.side(fixed: nil, proposal: ProposedViewSize(width: 80, height: 50)), 50)
    XCTAssertEqual(BloomAvatarSquareLayout.side(fixed: nil, proposal: .unspecified), 64)
    XCTAssertEqual(BloomAvatarSquareLayout.side(fixed: nil, proposal: ProposedViewSize(width: .infinity, height: 40)), 40)
  }

  func testAClipHandsOverToIdleAndSaysWhenItsPoseChanges() throws {
    let empty = BloomBavFrame(file: 0, entries: [], silhouette: Path())
    let other = BloomBavFrame(file: 1, entries: [], silhouette: Path())
    // Idle: a second of 30 slots, the first 15 one pose and the rest another.
    let idle = BloomBavClip(duration: 1, count: 30, frames: [empty, other], grid: Array(repeating: 0, count: 15) + Array(repeating: 1, count: 15))
    let reaction = BloomBavClip(duration: 0.5, count: 15, frames: [other], grid: Array(repeating: 0, count: 15))
    XCTAssertEqual(idle.change[0], 15)
    XCTAssertEqual(idle.change[20], 30)
    var playback = BloomAvatarPlayback()
    let clips: [BloomBavClip?] = [idle, reaction, nil]
    let first = try XCTUnwrap(playback.sample(clips, at: 10.1))
    XCTAssertEqual(first.frame.file, 0)
    XCTAssertEqual(first.next, 10.5, accuracy: 1e-9)
    playback.play(BloomAvatarPlayback.reaction, at: 20)
    XCTAssertEqual(try XCTUnwrap(playback.sample(clips, at: 20.2)).frame.file, 1)
    // The reaction ends at 20.5 and idle starts there.
    XCTAssertEqual(try XCTUnwrap(playback.sample(clips, at: 20.6)).frame.file, 0)
    // A work clip the file lacks plays idle.
    playback.play(BloomAvatarPlayback.work, at: 30, repeats: 2)
    XCTAssertNotNil(playback.sample(clips, at: 30.1))
    playback.enter(at: 40)
    XCTAssertEqual(playback.entrance(at: 40.125), 0.5, accuracy: 1e-9)
    XCTAssertEqual(playback.entrance(at: 41), 1)
  }

  func testThePackedStillsParse() throws {
    let file = URL(fileURLWithPath: #filePath).deletingLastPathComponent()
      .appendingPathComponent("../../../assets/avatars/blue_beret.still.bav").standardized
    guard let data = try? Data(contentsOf: file) else { throw XCTSkip("the runtime's avatar assets are not beside this checkout") }
    let still = try XCTUnwrap(BloomBavFile.parseStill(data))
    XCTAssertFalse(still.slots.isEmpty)
    let own = try XCTUnwrap(BloomAvatarAccessories.firstIndex(of: "felipe_beret"))
    let frame = try XCTUnwrap(still.stills[own] ?? still.stills[0])
    XCTAssertFalse(frame.entries.isEmpty)
    XCTAssertFalse(frame.silhouette.isEmpty)
    XCTAssertEqual(BloomAgentAvatarPresets.inks(still, body: still.body).count, still.slots.count)
    XCTAssertNil(BloomBavFile.parseStill(Data([0x42, 0x41, 0x56, 0x31, 0xFF])))
  }

  // MARK: AmbientField

  func testTheFieldsFloatLoopReturnsToItsOrigin() {
    let blob = BloomAmbientGeometry.blobs[0]
    XCTAssertEqual(BloomAmbientGeometry.pose(blob, phase: 0), BloomAmbientGeometry.origin)
    XCTAssertEqual(BloomAmbientGeometry.pose(blob, phase: 1.0 / 3).scale, blob.a.scale, accuracy: 1e-9)
    XCTAssertEqual(BloomAmbientGeometry.pose(blob, phase: 0.999_999).x, 0, accuracy: 1e-4)
    XCTAssertEqual(BloomAmbientGeometry.enterEase(0), 0)
    XCTAssertEqual(BloomAmbientGeometry.enterEase(1), 1)
    XCTAssertGreaterThan(BloomAmbientGeometry.enterEase(0.3), 0.5)
    XCTAssertTrue(BloomAmbientGeometry.entrance(0, elapsed: nil) == (1, 1))
    XCTAssertTrue(BloomAmbientGeometry.entrance(2, elapsed: 0.5) == (0, 0))
    XCTAssertEqual(BloomAmbientState("thinking"), .thinking)
    XCTAssertEqual(BloomAmbientLayout("nope"), .screen)
  }

  func testTheFieldAnswersTheVoiceAndIsStillAtSilence() {
    typealias G = BloomAmbientGeometry
    // At silence no swell and no brightening, whatever the beat.
    XCTAssertEqual(G.swell(reach: 1.2, level: 0, pulse: 0.9), 1)
    XCTAssertEqual(G.brightness(0.4, level: 0), 0.4)
    // At full voice a blob of reach 1 swells by 0.3 at mid beat, and the beat adds or takes 0.15.
    XCTAssertEqual(G.swell(reach: 1, level: 1, pulse: 0.5), 1.3, accuracy: 1e-9)
    XCTAssertEqual(G.swell(reach: 1, level: 1, pulse: 1), 1.45, accuracy: 1e-9)
    XCTAssertEqual(G.brightness(0.55, level: 1), 0.825, accuracy: 1e-9)
    XCTAssertEqual(G.brightness(0.9, level: 1), 1)
    // The louder of what is heard and what is said, clamped.
    var options = AmbientFieldOptions()
    options.input = 0.2
    options.output = 0.7
    XCTAssertEqual(options.level, 0.7)
    options.input = 3
    XCTAssertEqual(options.level, 1)
    // The meter's ease: quick up, slower down, there after a few time constants.
    XCTAssertEqual(G.eased(from: 0, to: 1, elapsed: 0), 0)
    XCTAssertEqual(G.eased(from: 0, to: 1, elapsed: 0.06), 1 - exp(-1), accuracy: 1e-9)
    XCTAssertEqual(G.eased(from: 1, to: 0, elapsed: 0.2), exp(-1), accuracy: 1e-9)
    XCTAssertEqual(G.eased(from: 0, to: 1, elapsed: 1), 1, accuracy: 1e-6)
    XCTAssertEqual(G.pulse(0), 0, accuracy: 1e-9)
    XCTAssertEqual(G.pulse(0.9), 1, accuracy: 1e-9)
  }
}
#endif
