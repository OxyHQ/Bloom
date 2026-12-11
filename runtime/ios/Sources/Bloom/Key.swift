// A tuple a view watches (`.task(id: (locale, attempt))`, `.onChange(of: (a, b))`): Swift's tuples are no `Equatable`, so the
// compiler writes `BloomKey(locale, attempt)`, equal when each value is, as Bloom compares the tuple.

public struct BloomKey<each Value: Equatable>: Equatable {
  public let values: (repeat each Value)

  public init(_ values: repeat each Value) { self.values = (repeat each values) }

  public static func == (a: Self, b: Self) -> Bool {
    for (left, right) in repeat (each a.values, each b.values) {
      if left != right { return false }
    }
    return true
  }
}

extension BloomKey: Sendable where repeat each Value: Sendable {}
