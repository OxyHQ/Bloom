import Bloom
import Foundation
import Testing
@testable import BloomUI

/// `VideoPlayer.keepAlive(_:onSuperseded:)` as the DOM's and Android's pools keep a player (the shell's media dock): never paused by
/// another player starting, left playing by a view that disappears, told when another starts with its sound.
@MainActor
@Suite(.serialized) struct VideoKeepAliveTests {
  private func player(_ name: String) -> VideoPlayer { VideoPlayer(url: BloomURL(string: "https://example.invalid/\(name).mp4")!) }

  /// The players this test made let go of the one-at-a-time slot and the kept list.
  private func reset(_ players: VideoPlayer...) {
    for p in players {
      p.keepAlive(false)
      p.pause()
    }
    VideoPlayer.current = nil
  }

  @Test func anOrdinaryPlayerPausesTheOneBefore() {
    let a = player("a"), b = player("b")
    defer { reset(a, b) }
    a.play()
    b.play()
    #expect(!a.isPlaying)
    #expect(b.isPlaying)
  }

  @Test func aKeptPlayerPlaysOnAndIsToldItWasSuperseded() {
    guard !AudioSession.shared.isMuted else { return }
    let dock = player("dock"), feed = player("feed")
    defer { reset(dock, feed) }
    var superseded = 0
    dock.play()
    dock.keepAlive(true, onSuperseded: { superseded += 1 })
    #expect(dock.isKeptAlive)
    feed.play()
    #expect(dock.isPlaying, "another player starting never pauses a kept one")
    #expect(feed.isPlaying)
    #expect(superseded == 1)
  }

  @Test func aSilentPlayerDoesNotSupersede() {
    let dock = player("dock"), preview = player("preview")
    defer { reset(dock, preview) }
    var superseded = 0
    dock.keepAlive(true, onSuperseded: { superseded += 1 })
    dock.play()
    preview.isMuted = true
    preview.loops = true
    preview.play()
    #expect(dock.isPlaying)
    #expect(superseded == 0, "a feed's muted preview takes nothing from the dock")
  }

  @Test func aPausedKeptPlayerIsNotTold() {
    let dock = player("dock"), feed = player("feed")
    defer { reset(dock, feed) }
    var superseded = 0
    dock.keepAlive(true, onSuperseded: { superseded += 1 })
    feed.play()
    #expect(superseded == 0)
  }

  @Test func letGoItIsAnOrdinaryPlayerAgain() {
    let dock = player("dock"), feed = player("feed")
    defer { reset(dock, feed) }
    var superseded = 0
    dock.keepAlive(true, onSuperseded: { superseded += 1 })
    dock.keepAlive(false)
    #expect(!dock.isKeptAlive)
    dock.play()
    feed.play()
    #expect(!dock.isPlaying)
    #expect(superseded == 0)
  }

  @Test func aViewThatDisappearsLeavesAKeptPlayerPlaying() {
    let dock = player("dock"), feed = player("feed")
    defer { reset(dock, feed) }
    dock.keepAlive(true)
    #expect(!videoPausesOnDisappear(dock), "scrolled away or covered, the dock's player plays on")
    #expect(videoPausesOnDisappear(feed))
  }

  @Test func aKeptPlayerPausedSinceItPlayedStaysPausedAsItsPageShowsItAgain() {
    let dock = player("dock"), fresh = player("fresh")
    defer { reset(dock, fresh) }
    dock.keepAlive(true)
    #expect(videoAutoplaysOnAppear(dock), "never played: autoplay plays it")
    dock.play()
    dock.pause()
    #expect(!videoAutoplaysOnAppear(dock), "paused in the dock: it stays paused")
    #expect(videoAutoplaysOnAppear(fresh))
    fresh.held = true
    #expect(!videoAutoplaysOnAppear(fresh), "paused with the controls: it stays paused")
  }

  @Test func theSoundTurnedOnSupersedesTheKeptOne() {
    guard !AudioSession.shared.isMuted else { return }
    let dock = player("dock"), feed = player("feed")
    defer { reset(dock, feed) }
    var superseded = 0
    feed.isMuted = true
    feed.play()
    dock.keepAlive(true, onSuperseded: { superseded += 1 })
    dock.isMuted = true
    dock.play()
    #expect(feed.isPlaying, "a silent kept start leaves the feed's player alone")
    feed.isMuted = false
    BloomKeptVideos.soundOn()
    #expect(superseded == 1)
  }

  @Test func theDockPlaysOnAsAFeedVideoAutoplaysIntoView() {
    guard !AudioSession.shared.isMuted else { return }
    let dock = player("dock"), feed = player("feed")
    defer { reset(dock, feed) }
    var superseded = 0
    // The reader watched a video with its sound and went elsewhere: the dock keeps it, playing.
    dock.play()
    dock.keepAlive(true, onSuperseded: { superseded += 1 })
    // A feed video with its sound comes into view and autoplays (`.autoplay()`): silent beside the dock, which plays on.
    feed.autoplay()
    #expect(feed.isPlaying)
    #expect(feed.silentNow, "a preview takes no sound from the dock")
    #expect(dock.isPlaying)
    #expect(!dock.silentNow)
    #expect(superseded == 0, "a feed's preview never closes the dock")
    // The app's sound turned on again: still the dock's.
    BloomKeptVideos.soundOn()
    #expect(superseded == 0)
    // The reader taps the feed video: theirs now, with its sound, and the dock is told.
    feed.play()
    #expect(!feed.silentNow)
    #expect(superseded == 1)
  }
}
