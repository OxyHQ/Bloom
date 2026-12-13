import Bloom
import Foundation
import Testing
@testable import BloomUI

/// `BloomVideoLifecycle`, as Android's `MediaLifecycle` and the DOM's page visibility: the app leaving the front pauses every player
/// playing, and back in front nothing plays again with its sound, only a silent preview autoplaying on screen.
@MainActor
@Suite(.serialized) struct VideoLifecycleTests {
  private func player(_ name: String) -> VideoPlayer { VideoPlayer(url: BloomURL(string: "https://example.invalid/\(name).mp4")!) }

  private func reset(_ players: VideoPlayer...) {
    BloomVideoLifecycle.moved(front: true)
    for p in players {
      p.keepAlive(false)
      p.pause()
    }
    VideoPlayer.current = nil
  }

  @Test func leavingTheFrontPausesEveryPlayerPlaying() {
    let dock = player("dock"), film = player("film"), idle = player("idle")
    defer { reset(dock, film, idle) }
    dock.keepAlive(true)
    dock.isMuted = true
    dock.play()
    film.play()
    #expect(dock.isPlaying && film.isPlaying)
    BloomVideoLifecycle.moved(front: false)
    #expect(!dock.isPlaying, "a kept player pauses too: nothing plays behind the app")
    #expect(!film.isPlaying)
    #expect(!idle.isPlaying)
    BloomVideoLifecycle.moved(front: true)
    #expect(!film.isPlaying, "back in front, nothing plays again on its own")
    #expect(!dock.isPlaying, "not autoplaying on screen: it waits for the reader")
  }

  @Test func aSilentAutoplayingPreviewOnScreenPlaysAgain() {
    let preview = player("preview"), loud = player("loud")
    defer { reset(preview, loud) }
    preview.isMuted = true
    preview.autoplayShown = true
    preview.play()
    BloomVideoLifecycle.moved(front: false)
    #expect(!preview.isPlaying)
    BloomVideoLifecycle.moved(front: true)
    #expect(preview.isPlaying)
    preview.pause()
    guard !AudioSession.shared.isMuted else { return }
    loud.autoplayShown = true
    loud.play()
    BloomVideoLifecycle.moved(front: false)
    BloomVideoLifecycle.moved(front: true)
    #expect(!loud.isPlaying, "with its sound, it waits for the reader")
  }

  @Test func aPlayerPausedBeforeLeavingIsNotStartedOnReturn() {
    let preview = player("preview")
    defer { reset(preview) }
    preview.isMuted = true
    preview.autoplayShown = true
    preview.play()
    preview.pause()
    BloomVideoLifecycle.moved(front: false)
    BloomVideoLifecycle.moved(front: true)
    #expect(!preview.isPlaying)
  }
}
