// Bloom (realtime): Live.bloom's `LiveCounters` and `liveVersion`, the store numbers the server sends whole land in, so a view
// that reads them updates when the server says something changed; writes take the server's order (`version`), so a snapshot read
// over HTTP and the events that cross it never double count, whatever order they arrive in. (`LiveList` and `LivePresence` are
// not ported yet: no app's Swift uses them.)
import Foundation
import Observation

/// The server's order of an event, in milliseconds: an ISO timestamp (`2026-12-10T08:00:00.000Z`), a number (a sequence or epoch
/// milliseconds), or now when it says neither (the order the events arrive in).
public func liveVersion(_ value: JSONValue?) -> Double {
  guard let given = value else { return Date.now.millisecondsSince1970 }
  if let number = given.number { return number }
  if let text = given.string, let date = try? Date(text, strategy: .iso8601) {
    let ms = date.millisecondsSince1970
    if !ms.isNaN { return ms }
  }
  return Date.now.millisecondsSince1970
}

/// One counter as an event set it: its number, the server's version, and the snapshot the row drew when it first read it.
private final class LiveCount {
  let value: Int
  let version: Double
  var over: Int? = nil

  init(value: Int, version: Double) {
    self.value = value
    self.version = version
  }
}

/// Counters by id and field that the server sends whole, never as a change (a post's likes, replies, reposts): the newest by the
/// server's `version` wins, an older one arriving late is dropped, and a counter the server leaves out is left as it is.
@Observable
public final class LiveCounters {
  /// What the events said, by `id|field`: what the views read, so a change draws them again.
  public private(set) var values: OrderedDictionary<String, Int> = [:]
  @ObservationIgnored private var held: [String: LiveCount] = [:]

  public init() {}

  /// The count of `field` on `id` to draw over `shown`, the snapshot the view holds: the event's number while the view still draws
  /// the snapshot it arrived over, else `shown` (a read made since replaced it).
  public func count(_ id: String, _ field: String, shown: Int) -> Int {
    let key = "\(id)|\(field)"
    guard let live = values[key], let entry = held[key] else { return shown }
    if entry.over == nil { entry.over = shown }
    return entry.over == shown ? live : shown
  }

  /// Sets `field` of `id` to `value` as of `version`; none (a counter the event leaves out) changes nothing. Whether it was
  /// applied: an equal or newer version held keeps its number.
  @discardableResult
  public func set(_ id: String, _ field: String, _ value: Int?, version: Double) -> Bool {
    guard let number = value else { return false }
    if id.isEmpty { return false }
    let key = "\(id)|\(field)"
    if let entry = held[key], entry.version >= version { return false }
    let entry = LiveCount(value: number, version: version)
    // The row drew a snapshot already: the new number is drawn over that same one.
    if let previous = held[key] { entry.over = previous.over }
    held[key] = entry
    values = values.setting(key, number)
    return true
  }

  /// Forgets every counter of `id` (the post went away).
  public func forget(_ id: String) {
    let prefix = "\(id)|"
    let keys = values.keys.filter { $0.hasPrefix(prefix) }
    if keys.isEmpty { return }
    var next = values
    for key in keys {
      _ = next.removeValue(forKey: key)
      held.removeValue(forKey: key)
    }
    values = next
  }
}
