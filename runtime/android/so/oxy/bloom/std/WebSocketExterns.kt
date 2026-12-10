// The standard library's WebSocket externs (stdlib/Bloom/WebSocket.bloom's `extern module
// "./socket-connection"`) on the JVM and Android, as the TypeScript runtime's over the platform's
// `WebSocket` (socket-connection.ts): one OkHttp connection per `socketOpen`, its events handed to the
// program's closures on OkHttp's reader thread (as `HTTPClient.stream`'s chunks arrive on the IO
// dispatcher's), `onClose` once and last, a cancelled `TaskSignal` closing the connection. A connection
// that ends is over: reconnecting is the program's (a new `socketOpen`). The headers are sent in the
// handshake, as Node's and React Native's WebSocket send them (a browser's cannot).
package so.oxy.bloom.std

import java.util.concurrent.TimeUnit
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocketListener
import okio.ByteString
import okio.ByteString.Companion.toByteString
import okhttp3.WebSocket as OkSocket

/** A connection: its socket once the request is made, its state and whether it has told the program it closed. */
internal class SocketConnection {
  @Volatile var socket: OkSocket? = null
  /** 0 connecting, 1 open, 2 closing, 3 closed (`WebSocket.readyState`). */
  @Volatile var state: Int = 0
  private val told = java.util.concurrent.atomic.AtomicBoolean(false)

  /** True for the first caller only: `onClose` runs once. */
  fun finish(): Boolean = told.compareAndSet(false, true).also { if (it) state = 3 }
}

private val socketClient: OkHttpClient by lazy {
  OkHttpClient.Builder()
    // No read timeout (a socket is silent between messages) and a ping that finds a connection that died.
    .readTimeout(0, TimeUnit.MILLISECONDS)
    .pingInterval(30, TimeUnit.SECONDS)
    .build()
}

internal fun socketOpen(
  url: String,
  headers: Map<String, String>,
  protocols: List<String>,
  signal: TaskSignal?,
  onOpen: () -> Unit,
  onText: (String) -> Unit,
  onBinary: (List<Long>) -> Unit,
  onClose: (Long, String) -> Unit,
  onError: (String) -> Unit,
): Any {
  val connection = SocketConnection()
  val finish = { code: Int, reason: String -> if (connection.finish()) onClose(code.toLong(), reason) }
  if (signal?.aborted == true) {
    finish(1000, "cancelled")
    return connection
  }
  val request = try {
    Request.Builder().url(url).apply {
      for ((name, value) in headers) header(name, value)
      if (protocols.isNotEmpty()) header("Sec-WebSocket-Protocol", protocols.joinToString(", "))
    }.build()
  } catch (error: IllegalArgumentException) {
    val message = error.message ?: "not a WebSocket address"
    onError(message)
    finish(1006, message)
    return connection
  }
  connection.socket = socketClient.newWebSocket(
    request,
    object : WebSocketListener() {
      override fun onOpen(webSocket: OkSocket, response: Response) {
        if (connection.state == 0) connection.state = 1
        onOpen()
      }

      override fun onMessage(webSocket: OkSocket, text: String) = onText(text)

      override fun onMessage(webSocket: OkSocket, bytes: ByteString) =
        onBinary(bytes.toByteArray().map { (it.toInt() and 0xFF).toLong() })

      // The server started closing: answer, and the program hears `onClosed` when it is over.
      override fun onClosing(webSocket: OkSocket, code: Int, reason: String) {
        connection.state = 2
        webSocket.close(code, reason)
      }

      override fun onClosed(webSocket: OkSocket, code: Int, reason: String) = finish(code, reason)

      override fun onFailure(webSocket: OkSocket, t: Throwable, response: Response?) {
        val message = t.message ?: "the connection failed"
        if (connection.state != 3) onError(message)
        finish(1006, message)
      }
    },
  )
  signal?.onAbort {
    val socket = connection.socket
    if (socket == null || connection.state == 3) finish(1000, "cancelled")
    else if (connection.state <= 1) {
      connection.state = 2
      socket.close(1000, "cancelled")
    }
  }
  return connection
}

internal fun socketSend(socket: Any?, text: String): Boolean {
  val connection = socket as SocketConnection
  return connection.state == 1 && (connection.socket?.send(text) ?: false)
}

internal fun socketSendBytes(socket: Any?, bytes: List<Long>): Boolean {
  val connection = socket as SocketConnection
  if (connection.state != 1) return false
  val payload = ByteArray(bytes.size) { bytes[it].toByte() }
  return connection.socket?.send(payload.toByteString()) ?: false
}

/**
 * Starts the closing handshake with [code] and [reason]; the program hears `onClose` when it ends. Like a browser's, a code
 * that is not 1000 or in 3000–4999 is refused (the connection stays as it was).
 */
internal fun socketClose(socket: Any?, code: Long, reason: String) {
  val connection = socket as SocketConnection
  if (connection.state > 1) return
  connection.state = 2
  connection.socket?.close(code.toInt(), reason)
}

internal fun socketState(socket: Any?): Long = (socket as SocketConnection).state.toLong()
