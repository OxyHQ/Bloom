// `Map<K, V>` and `Map()` in emitted Swift are not a map view: BloomUI has no `Map` node (Kotlin and the DOM draw none; the map nodes
// are `MapControls`, `MapPriceMarker`, … of the place kits). They are the language's JS `Map` (the checker's `Ty::JsMap`, Kotlin's
// `Map<K, V>`): `public var localStamps: Map<String, FeedLocalStamp> = Map()` and `input.localStamps.get(key)` (Mention's FeedRows).
// The Swift emitter spells that type by its name, so the runtime gives the name: Bloom's ordered map (`OrderedDictionary`, insertion
// order as JS keeps it) and the JS `Map` API over it. The emitter could write `OrderedDictionary<K, V>`, `[:]` and `m[k]` itself; then
// this file can go.
#if canImport(SwiftUI)
import Bloom

/// The language's `Map<K, V>` (JS's `Map`): an ordered map.
public typealias Map<Key: Hashable, Value> = OrderedDictionary<Key, Value>

extension OrderedDictionary {
  /// `map.get(key)`: the value at `key`, or none.
  public func get(_ key: Key) -> Value? { self[key] }
  /// `map.has(key)`.
  public func has(_ key: Key) -> Bool { self[key] != nil }
  /// `map.set(key, value)`: a held key keeps its place.
  public mutating func set(_ key: Key, _ value: Value) { self[key] = value }
  /// `map.delete(key)`: whether the key was held.
  @discardableResult public mutating func delete(_ key: Key) -> Bool {
    guard self[key] != nil else { return false }
    self[key] = nil
    return true
  }
  /// `map.size`.
  public var size: Int { count }
}
#endif
