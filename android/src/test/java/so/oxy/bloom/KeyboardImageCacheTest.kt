package so.oxy.bloom

import java.io.ByteArrayInputStream
import java.io.IOException
import java.io.InputStream
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

class KeyboardImageCacheTest {
  @get:Rule val temporary = TemporaryFolder()

  @Test fun detectsMediaFromBytesAndKeepsOriginalData() {
    val headers = mapOf(
      "png" to "\u0089PNG\r\n\u001a\n",
      "webp" to "RIFF\u0000\u0000\u0000\u0000WEBP",
      "gif" to "GIF89a",
      "jpeg" to "\u00ff\u00d8\u00ff",
    )
    for ((ext, magic) in headers) {
      val bytes = (magic + "sample keyboard data").toByteArray(Charsets.ISO_8859_1)
      val image = KeyboardImageCache.copy(temporary.root, bytes.inputStream())
      assertEquals("image/$ext", image.mime)
      assertArrayEquals(bytes, image.file.readBytes())
      assertEquals(temporary.root.resolve("bloom-keyboard-images"), image.file.parentFile)
    }
    assertThrows(IOException::class.java) { KeyboardImageCache.copy(temporary.root, "<svg></svg>bad".byteInputStream()) }
  }

  @Test fun rejectsAStreamThatCrossesTheLimitWithoutLeavingPartialFiles() {
    val prefix = ByteArrayInputStream("GIF89a".toByteArray())
    val infinite = object : InputStream() { override fun read() = 0
      override fun read(b: ByteArray, off: Int, len: Int): Int { b.fill(0, off, off+len); return len }
    }
    assertThrows(KeyboardImageTooLarge::class.java) {
      KeyboardImageCache.copy(temporary.root, java.io.SequenceInputStream(prefix, infinite))
    }
    assertEquals(0, temporary.root.resolve("bloom-keyboard-images").listFiles()?.size)
  }
}
