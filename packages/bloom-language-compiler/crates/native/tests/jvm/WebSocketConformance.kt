// `WebSocket` (stdlib/Bloom/WebSocket.bloom) on the Kotlin backend, through the runtime's `WebSocketExterns.kt` over OkHttp
// and a real socket: a server that speaks RFC 6455 on the loopback (handshake, masked client frames, text, binary, ping, close),
// so each message, the headers of the handshake, both sides' closing codes, a refused connection, a cancelled signal and a
// connection made again after one ended are what the program sees.
import bloom.socketsjvm.sockets.connect
import bloom.socketsjvm.sockets.jitterBounds
import bloom.socketsjvm.sockets.realtimeWaits
import bloom.socketsjvm.sockets.sendCounting
import java.io.InputStream
import java.io.OutputStream
import java.net.ServerSocket
import java.net.Socket
import java.security.MessageDigest
import java.util.Base64
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread
import so.oxy.bloom.std.TaskSignal
import so.oxy.bloom.std.socketState

private var failed = 0

private fun check(what: String, got: Any?, want: Any?) {
  if (got != want) {
    failed++
    println("websocket: $what is $got, expected $want")
  }
}

/** Frames of RFC 6455, enough for the test: no fragmentation, payloads under 64 KiB. */
private fun readFrame(input: InputStream): Pair<Int, ByteArray>? {
  val first = input.read()
  if (first < 0) return null
  val second = input.read()
  var length = second and 0x7F
  if (length == 126) length = (input.read() shl 8) or input.read()
  val masked = second and 0x80 != 0
  val mask = if (masked) ByteArray(4).also { input.readNBytes(it, 0, 4) } else null
  val payload = input.readNBytes(length)
  if (mask != null) for (i in payload.indices) payload[i] = (payload[i].toInt() xor mask[i % 4].toInt()).toByte()
  return (first and 0x0F) to payload
}

private fun writeFrame(out: OutputStream, opcode: Int, payload: ByteArray) {
  out.write(0x80 or opcode)
  if (payload.size < 126) out.write(payload.size) else { out.write(126); out.write(payload.size shr 8); out.write(payload.size and 0xFF) }
  out.write(payload)
  out.flush()
}

private fun serve(client: Socket) {
  val input = client.getInputStream()
  val out = client.getOutputStream()
  val head = StringBuilder()
  while (!head.endsWith("\r\n\r\n")) head.append(input.read().toChar())
  val lines = head.toString().split("\r\n")
  fun header(name: String) = lines.firstOrNull { it.lowercase().startsWith("$name:") }?.substringAfter(":")?.trim()
  val accept = Base64.getEncoder().encodeToString(
    MessageDigest.getInstance("SHA-1").digest((header("sec-websocket-key") + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").toByteArray()),
  )
  out.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: $accept\r\n\r\n".toByteArray())
  out.flush()
  while (true) {
    val (opcode, payload) = readFrame(input) ?: break
    when (opcode) {
      1 -> {
        val text = String(payload, Charsets.UTF_8)
        when (text) {
          "headers" -> writeFrame(out, 1, "x-token=${header("x-token")}".toByteArray())
          "bye" -> { writeFrame(out, 8, byteArrayOf((4001 shr 8).toByte(), (4001 and 0xFF).toByte()) + "server done".toByteArray()); }
          else -> writeFrame(out, 1, "echo:$text".toByteArray())
        }
      }
      2 -> writeFrame(out, 2, payload.reversedArray())
      8 -> { writeFrame(out, 8, payload); break }
      9 -> writeFrame(out, 10, payload)
    }
  }
  client.close()
}

/** Waits until [lines] holds a line that starts with [prefix] (the events arrive on OkHttp's thread). */
private fun await(lines: CopyOnWriteArrayList<String>, prefix: String, seconds: Long = 5): Boolean {
  val until = System.nanoTime() + TimeUnit.SECONDS.toNanos(seconds)
  while (System.nanoTime() < until) {
    if (lines.any { it.startsWith(prefix) }) return true
    Thread.sleep(10)
  }
  return false
}

fun main() {
  val server = ServerSocket(0, 8, java.net.InetAddress.getByName("127.0.0.1"))
  thread(isDaemon = true) {
    while (true) {
      val c = try { server.accept() } catch (_: java.net.SocketException) { break }
      thread(isDaemon = true) { runCatching { serve(c) } }
    }
  }
  val url = "ws://127.0.0.1:${server.localPort}/"

  // 1. Text, binary, the handshake's headers, and a client's own closing.
  val a = CopyOnWriteArrayList<String>()
  val socket = connect(url, mapOf("x-token" to "secret"), null) { a.add(it) }
  check("send while connecting", socket.sendBytes(listOf(1L)), false)
  check("the connection opens", await(a, "open"), true)
  check("it is open", socketState(socket.handle), 1L)
  check("a text message is sent", socket.send("hello"), true)
  check("its echo arrives", await(a, "text:echo:hello"), true)
  socket.send("headers")
  check("the handshake carried the header", await(a, "text:x-token=secret"), true)
  check("a binary message is sent", sendCounting(socket, 250, 10), true)
  // The server answers the bytes reversed: 259 wraps to the byte 3, so the first byte back is the last sent (259 and 255 = 3).
  check("its reversal arrives", await(a, "bytes:10:3"), true)
  socket.close(1000, "done")
  check("the closing is heard once, with its code and reason", await(a, "close:1000:done"), true)
  Thread.sleep(100)
  check("onClose ran once", a.count { it.startsWith("close:") }, 1)
  check("it is closed", socketState(socket.handle), 3L)
  check("a message after the close is refused", socket.send("late"), false)

  // 2. The server closes: the program hears its code and reason.
  val b = CopyOnWriteArrayList<String>()
  val second = connect(url, emptyMap(), null) { b.add(it) }
  await(b, "open")
  second.send("bye")
  check("the server's closing code and reason", await(b, "close:4001:server done"), true)

  // 3. A connection made again after one ended is a new one.
  val c = CopyOnWriteArrayList<String>()
  val again = connect(url, emptyMap(), null) { c.add(it) }
  await(c, "open")
  again.send("again")
  check("a new connection works", await(c, "text:echo:again"), true)

  // 4. A cancelled signal closes the connection; one aborted before it connects never does.
  val d = CopyOnWriteArrayList<String>()
  val signal = TaskSignal()
  val cancelled = connect(url, emptyMap(), signal) { d.add(it) }
  await(d, "open")
  // `aborted` is settable inside the runtime's module, which the harness is compiled into.
  signal.aborted = true
  check("the cancellation closes it", await(d, "close:1000:"), true)
  val e = CopyOnWriteArrayList<String>()
  val early = TaskSignal().also { it.aborted = true }
  connect(url, emptyMap(), early) { e.add(it) }
  check("an aborted signal never connects", await(e, "close:1000:cancelled"), true)
  check("and never opens", e.none { it == "open" }, true)

  // 5. Nothing listening: an error, then one closing with 1006.
  val dead = ServerSocket(0).also { it.close() }
  val f = CopyOnWriteArrayList<String>()
  connect("ws://127.0.0.1:${dead.localPort}/", emptyMap(), null) { f.add(it) }
  check("a refused connection is an error", await(f, "error"), true)
  check("then a closing with 1006", await(f, "close:1006:"), true)
  check("the error comes before the closing", f.indexOf("error") < f.indexOfFirst { it.startsWith("close:") }, true)

  // 6. A malformed address is reported the same way, not thrown.
  val g = CopyOnWriteArrayList<String>()
  connect("not a url", emptyMap(), null) { g.add(it) }
  check("an address that is none is an error and a closing", g.toList().let { it.size == 2 && it[0] == "error" && it[1].startsWith("close:1006:") }, true)

  // 7. The backoff: 1 s doubling to the 30 s ceiling, the jitter spreading ±50 %.
  check("the realtime waits", realtimeWaits(), listOf(1.0, 2.0, 4.0, 8.0, 16.0, 30.0, 30.0, 30.0))
  check("the jitter's bounds after the third failure", jitterBounds(), listOf(4.0, 12.0))

  server.close()
  if (failed > 0) {
    println("websocket: $failed check(s) failed")
    System.exit(1)
  }
  println("websocket: ok")
  System.exit(0)
}
