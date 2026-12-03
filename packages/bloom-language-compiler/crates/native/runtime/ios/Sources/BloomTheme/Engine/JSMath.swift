// V8 uses fdlibm for these transcendental functions and platform std::pow for Math.pow.
#if canImport(Darwin)
import Darwin
#endif

@inline(__always) func jsPow(_ x: Double, _ y: Double) -> Double {
  if y.isNaN { return .nan }
  if y.isInfinite && (x == 1 || x == -1) { return .nan }
  if y == 2 { return x * x }
  if y == 0.5 {
    if x.isInfinite { return .infinity }
    return (x + 0).squareRoot()
  }
  #if canImport(Darwin)
  return Darwin.pow(x, y)
  #else
  return GlibcPow.pow(x, y, fma: true)
  #endif
}

@inline(__always) func jsCbrt(_ x: Double) -> Double { Fdlibm.cbrt(x) }
@inline(__always) func jsAtan2(_ y: Double, _ x: Double) -> Double { Fdlibm.atan2(y, x) }
@inline(__always) func jsExp(_ x: Double) -> Double { Fdlibm.exp(x) }
@inline(__always) func jsLog(_ x: Double) -> Double { Fdlibm.log(x) }
@inline(__always) func jsSin(_ x: Double) -> Double { Fdlibm.sin(x) }
@inline(__always) func jsCos(_ x: Double) -> Double { Fdlibm.cos(x) }
