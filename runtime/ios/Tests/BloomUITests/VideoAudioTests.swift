import Foundation
import Testing
@testable import BloomUI

// The audio language of a stream with more than one audio rendition (`Video.swift`, the DOM's `video-audio.ts`): which rendition plays
// first (the reader's remembered language, else `.audioLanguage`, else the playlist's default), how a language names a rendition, the
// menu's row, and the reader's choice kept on the device by language.
@Suite struct VideoAudioTests {
  private let tracks = [
    VideoAudioOption(name: "English", language: "en"),
    VideoAudioOption(name: "Español", language: "es-419"),
    VideoAudioOption(name: "Português", language: "pt-BR"),
    VideoAudioOption(name: "English (UK)", language: "en-GB"),
  ]

  @Test func aLanguageMatchesTheFullTagThenThePrimarySubtagInAnyCase() {
    #expect(videoAudioMatch(tracks, "ES-419") == 1)
    #expect(videoAudioMatch(tracks, "pt_br") == 2)
    #expect(videoAudioMatch(tracks, "es") == 1)
    #expect(videoAudioMatch(tracks, "pt-PT") == 2)
    // The bare tag is the closer match for a region the stream has no rendition of.
    #expect(videoAudioMatch(tracks, "en-AU") == 0)
    #expect(videoAudioMatch(tracks, "en-GB") == 3)
    #expect(videoAudioMatch(tracks, "ja") == -1)
    #expect(videoAudioMatch(tracks, "") == -1)
    #expect(videoAudioMatch(tracks, nil) == -1)
  }

  @Test func theRememberedLanguageWinsOverTheAppsWhichWinsOverTheDefault() {
    #expect(videoPickAudio(tracks, remembered: "pt", preferred: "es") == 2)
    // A remembered language the stream no longer has is passed over.
    #expect(videoPickAudio(tracks, remembered: "ja", preferred: "es") == 1)
    #expect(videoPickAudio(tracks, remembered: nil, preferred: "es") == 1)
    #expect(videoPickAudio(tracks, remembered: "ja", preferred: "ko") == -1)
    #expect(videoPickAudio(tracks, remembered: nil, preferred: nil) == -1)
  }

  @Test func aRowIsTheRenditionsNameElseItsLanguageElseItsPlace() {
    #expect(videoAudioName(VideoAudioOption(name: "Español", language: "es"), index: 0, word: "Audio") == "Español")
    #expect(videoAudioName(VideoAudioOption(name: " ", language: "fr"), index: 1, word: "Audio") == "fr")
    #expect(videoAudioName(VideoAudioOption(name: "", language: ""), index: 2, word: "Audio") == "Audio 3")
  }

  @Test func theChoiceIsKeptByLanguageAndARenditionWithNoneKeepsNothing() {
    let saved = UserDefaults.standard.string(forKey: VideoAudioChoice.key)
    defer {
      if let saved { UserDefaults.standard.set(saved, forKey: VideoAudioChoice.key) } else {
        UserDefaults.standard.removeObject(forKey: VideoAudioChoice.key)
      }
    }
    UserDefaults.standard.removeObject(forKey: VideoAudioChoice.key)
    #expect(VideoAudioChoice.remembered() == nil)
    VideoAudioChoice.remember("es")
    #expect(VideoAudioChoice.remembered() == "es")
    VideoAudioChoice.remember("  ")
    #expect(VideoAudioChoice.remembered() == "es")
  }
}
