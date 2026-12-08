// `stdlib/Bloom/SecureRandom.bloom`'s generator for the kotlin-compose backend: `java.security.SecureRandom`,
// Android's cryptographically secure generator (seeded by the system), one instance for the app.
package so.oxy.bloom.std

private val generator by lazy { java.security.SecureRandom() }

/** `count` bytes (0 to 255) from the system's secure generator. */
internal fun secureRandomBytes(count: Long): List<Long> {
  if (count <= 0) return emptyList()
  val bytes = ByteArray(count.toInt())
  generator.nextBytes(bytes)
  return bytes.map { (it.toInt() and 0xff).toLong() }
}
