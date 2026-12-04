// The standard library's HTTP externs (stdlib/Bloom/HTTP.bloom's `extern module "./runtime"`)
// on the JVM and Android, as the TypeScript runtime's over `fetch` (runtime.ts `request`):
// one request over `HttpURLConnection` on the IO dispatcher, its status, headers (lower-cased
// names) and body as text; a timeout or a cancellation throws. A status outside 200–299 is not
// an error here: `HTTPClient.send` (written in Bloom) throws the `HTTPError`, as a
// `BloomError` around it. ADR 0004's logic prototype; nothing of React Native is involved.
package so.oxy.bloom.std

import java.net.HttpURLConnection
import java.net.URI
import kotlin.coroutines.coroutineContext
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.job
import kotlinx.coroutines.withContext

/**
 * The app host's answer to a request before the network, as an OkHttp interceptor or the React
 * Native bench's `fetch` gives one: a bench build's fixture, a test's server. `null` (the default,
 * and the interceptor's answer for a request it does not know): the network.
 */
object BloomHttp {
  @Volatile
  var intercept: ((method: String, url: String, body: String?) -> HTTPReply?)? = null
}

internal suspend fun request(
  method: String,
  url: String,
  headers: Map<String, String>,
  body: String?,
  signal: TaskSignal?,
  timeoutMs: Double,
): HTTPReply = withContext(Dispatchers.IO) {
  BloomHttp.intercept?.invoke(method, url, body)?.let { return@withContext it }
  val connection = URI(url).toURL().openConnection() as HttpURLConnection
  try {
    connection.requestMethod = method
    connection.instanceFollowRedirects = true
    if (timeoutMs > 0) {
      connection.connectTimeout = timeoutMs.toInt()
      connection.readTimeout = timeoutMs.toInt()
    }
    for ((name, value) in headers) connection.setRequestProperty(name, value)
    if (body != null) {
      connection.doOutput = true
      connection.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
    }
    val status = connection.responseCode
    val stream = if (status in 200..399) connection.inputStream else connection.errorStream
    val text = stream?.use { it.readBytes().toString(Charsets.UTF_8) } ?: ""
    val out = LinkedHashMap<String, String>()
    for ((name, values) in connection.headerFields) {
      if (name != null) out[name.lowercase()] = values.joinToString(", ")
    }
    HTTPReply(status.toLong(), text, out)
  } finally {
    connection.disconnect()
  }
}

/**
 * `request`, the body handed to [onChunk] as it arrives (`HTTPClient.stream`, as the TypeScript
 * runtime's `requestStream` over `fetch`'s stream): text read a chunk at a time through a UTF-8 reader,
 * so a character is never split. A status outside 200–299 has its body read whole into `text` and no
 * chunk. The blocking read ends when the coroutine is cancelled (the connection is closed), and a
 * [signal] that was aborted stops it between chunks. The host's [BloomHttp.intercept] answers a test's
 * request whole, delivered as one chunk. The timeout is the connection's and the silence between chunks.
 */
internal suspend fun requestStream(
  method: String,
  url: String,
  headers: Map<String, String>,
  body: String?,
  signal: TaskSignal?,
  timeoutMs: Double,
  onChunk: (String) -> Unit,
): HTTPReply = withContext(Dispatchers.IO) {
  BloomHttp.intercept?.invoke(method, url, body)?.let { reply ->
    if (reply.status in 200..299 && reply.text.isNotEmpty()) onChunk(reply.text)
    return@withContext if (reply.status in 200..299) HTTPReply(reply.status, "", reply.headers) else reply
  }
  val connection = URI(url).toURL().openConnection() as HttpURLConnection
  // A closed connection ends a read that is blocked: cancelling the call must not wait for the server.
  val closing = coroutineContext.job.invokeOnCompletion { connection.disconnect() }
  try {
    connection.requestMethod = method
    connection.instanceFollowRedirects = true
    if (timeoutMs > 0) {
      connection.connectTimeout = timeoutMs.toInt()
      connection.readTimeout = timeoutMs.toInt()
    }
    for ((name, value) in headers) connection.setRequestProperty(name, value)
    if (body != null) {
      connection.doOutput = true
      connection.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
    }
    val status = connection.responseCode
    val out = LinkedHashMap<String, String>()
    for ((name, values) in connection.headerFields) {
      if (name != null) out[name.lowercase()] = values.joinToString(", ")
    }
    if (status !in 200..299) {
      val text = connection.errorStream?.use { it.readBytes().toString(Charsets.UTF_8) } ?: ""
      return@withContext HTTPReply(status.toLong(), text, out)
    }
    connection.inputStream.reader(Charsets.UTF_8).use { reader ->
      val buffer = CharArray(4096)
      while (true) {
        coroutineContext.ensureActive()
        if (signal?.aborted == true) throw CancellationException("cancelled")
        val read = reader.read(buffer)
        if (read < 0) break
        if (read > 0) onChunk(String(buffer, 0, read))
      }
    }
    HTTPReply(status.toLong(), "", out)
  } finally {
    closing.dispose()
    connection.disconnect()
  }
}

/** The `HTTPError` an error is (`as? HTTPError`, `catch let e as HTTPError`), or `null`. */
internal fun httpErrorFrom(error: Throwable): HTTPError? = (error as? BloomError)?.value as? HTTPError

/** `error.httpStatus`: an `HTTPError`'s status, or `null`. */
internal fun errorStatus(error: Throwable): Long? = httpErrorFrom(error)?.status

/** `error.httpBody`: an `HTTPError`'s body, or `null`. */
internal fun errorBody(error: Throwable): String? = httpErrorFrom(error)?.body
