// Bloom name -> Swift name
// Animation -> BloomAnimation
// AsyncStream -> BloomAsyncStream
// Calendar.timeZone -> Calendar.deviceTimeZone
// Character -> String
// Codec<T> -> T.Type
// ContinuousClock -> ContinuousClock.Instant
// DateComponents -> BloomDateComponents
// DecodingError -> BloomDecodingError
// Keyframe -> BloomKeyframe
// KeyframeTrack -> BloomKeyframeTrack
// Locale -> BloomLocale
// PresentationDetent -> BloomPresentationDetent
// Regex -> BloomRegex
// Result -> BloomResult
// Set -> OrderedSet
// Task<T> -> Task<T, any Error>
// TaskGroup -> BloomTaskGroup
// URL -> BloomURL
// URLQueryItem -> BloomURLQueryItem
// [String: V] -> OrderedDictionary<String, V>
// Date.distance(to:) -> Date.duration(to:)
// Double.ceil() -> Double.bloomCeil()
// Double.floor() -> Double.bloomFloor()
// Double.rounded() -> Double.bloomRounded()
// Double.truncated() -> Double.bloomTruncated()
// String.capitalized -> String.capitalizedFirst
// String.utf16 -> String.bloomUTF16
// UTF16View -> BloomUTF16View
//
// The table above is what the emitter reads: one `Bloom name -> Swift name` per line, types
// first, then members (`Type.member` on both sides). Everything else in the standard library
// keeps its Bloom name and labels. Why each is renamed:
//
// - `AsyncStream`, `TaskGroup`, `Regex`, `Result`, `DateComponents`, `DecodingError`, `URL`,
//   `URLQueryItem`, `Locale`: Swift or Foundation has a type of that name with other semantics
//   (a single-consumer stream; a group living only inside `withTaskGroup`; typed captures; an
//   `Error`-only failure; optional fields; an enum of contexts; unnormalised optional parts; an
//   optional value; the device's locale without `prefer`).
// - `Animation`, `Keyframe`, `KeyframeTrack`: SwiftUI's own (BloomUI imports SwiftUI whole); Bloom's are timing values in
//   milliseconds (`Animation.swift`).
// - `PresentationDetent`: SwiftUI's own, opaque; Bloom's is its kind and value (`Presentation.swift`), which BloomUI draws as
//   SwiftUI's.
// - `Tab` keeps its name (BloomUI's request); where SwiftUI is imported too, write `Bloom.Tab`.
// - `Character` is Bloom's alias of `String` (a grapheme cluster as a string).
// - `Codec<T>`: Swift's `Codable` needs no codec value; `Post.self` is the metatype, which every
//   API here takes (`JSON.decode(Post.self, from:)`), and `Array.codec(Post.self)` is `[Post].self`.
// - `Task<T>`: Swift's `Task` has two parameters; Bloom's throws `any Error`.
// - `ContinuousClock`: Bloom's clock value is Swift's `ContinuousClock.Instant`
//   (`ContinuousClock.now.milliseconds` works as written).
// - `[String: V]`, `Set<T>`: insertion-ordered, as JS's (`Collections.swift`).
// - `Calendar.timeZone`: a static beside Foundation's instance `timeZone` hides it.
// - `Date.distance(to:)`: Foundation's (`-> TimeInterval`) would make every call ambiguous.
// - Bloom's rounding methods retain Double (spec 4.3), even for non-finite inputs.
//   `rounded()` also rounds ties toward +∞. The Swift-only helpers below still return Int.
// - `String.capitalized`: Foundation's capitalizes every word.
//
// Spellings the emitter must keep (no rename, but Swift needs them written out):
// - `Date.formatted(_:date:time:locale:timeZone:now:)`, `Double.formatted(digits:locale:)`, `Int.formatted(locale:)`:
//   pass at least one argument (`formatted()` alone is Foundation's own). `Date.formatted(date:time:)` with those two
//   alone is Foundation's too (Swift prefers it, having no defaulted parameters): write `locale:` as well (`""`).
// - `String.compare(_:locale:)`: always pass `locale:` (`""` for the device's), else
//   Foundation's `compare(_:)` answers with a `ComparisonResult`.
// - `fatal()` traps (`fatalError`) instead of throwing.
// - `refreshAction(_:_:)` (Concurrency.bloom) takes a SwiftUI `Binding`: it belongs to BloomUI
//   (SwiftUI's `.refreshable` does it), not to this module.
// - `JSON.decode`, `HTTPResponse.json/decode`, `Regex.compile` and `orThrow` throw
//   (`try`); `JSON.parse` (as JSON.bloom: bad text is `.absent`), `JSON.encode` and `JSON.stringify` do not.
