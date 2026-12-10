// An options record of no declared struct (`AmbientField({ intensity: 1.0 })`, `{ label, onPress }` inside one): the Swift backend
// writes it as its parameter's value built field by field, `.with { o1 in o1.intensity = 1.0 }`, so a field left out keeps its default
// and the order is the source's; a spread is the starting value, `.with(base) { o1 in … }`. A node's options type conforms to
// `BloomOptions`: every field a `var` with its default, and an `init()` that makes the defaults.

public protocol BloomOptions {
  init()
}

extension BloomOptions {
  /// The defaults, then `build`'s fields.
  public static func with(_ build: (inout Self) -> Void) -> Self {
    var value = Self()
    build(&value)
    return value
  }

  /// `base`, then `build`'s fields over it.
  public static func with(_ base: Self, _ build: (inout Self) -> Void) -> Self {
    var value = base
    build(&value)
    return value
  }
}
