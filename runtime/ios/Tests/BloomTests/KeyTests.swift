import Testing
@testable import Bloom

/// `.task(id: (locale, attempt))`: a tuple a view watches, equal when each of its values is.
@Suite struct KeyTests {
  @Test func aKeyIsEqualWhenEachValueIs() {
    #expect(BloomKey("en", 1) == BloomKey("en", 1))
    #expect(BloomKey("en", 1) != BloomKey("en", 2))
    #expect(BloomKey("en", 1) != BloomKey("es", 1))
  }
}
