// The standard library's HTTP externs (stdlib/Bloom/HTTP.bloom's `extern module "./runtime"`)
// on the JVM and Android, as the TypeScript runtime's over `fetch` (runtime.ts `request`):
// one request on the app's one OkHttp client (BloomHttp.shared, BloomHttp.kt), its status, headers
// (lower-cased names) and body as text; a network failure or a timeout throws, and a cancelled
// caller cancels the call. A status outside 200–299 is not an error here: `HTTPClient.send`
// (written in Bloom) throws the `HTTPError`, as a `BloomError` around it. ADR 0004's logic
// prototype; nothing of React Native is involved.
package so.oxy.bloom.std

import java.util.concurrent.TimeUnit
import okhttp3.MediaType.Companion.toMediaTypeOrNull
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody

internal suspend fun request(
  method: String,
  url: String,
  headers: Map<String, String>,
  body: String?,
  signal: TaskSignal?,
  timeoutMs: Double,
): HTTPReply {
  (BloomHttp.intercept?.invoke(method, url, body) as? HTTPReply)?.let { return it }
  val client = if (timeoutMs > 0) {
    BloomHttp.shared.newBuilder()
      .connectTimeout(timeoutMs.toLong(), TimeUnit.MILLISECONDS)
      .readTimeout(timeoutMs.toLong(), TimeUnit.MILLISECONDS)
      .build()
  } else {
    BloomHttp.shared
  }
  val type = headers.entries.firstOrNull { it.key.equals("Content-Type", ignoreCase = true) }?.value
  val payload = when {
    body != null -> body.toRequestBody(type?.toMediaTypeOrNull())
    method.uppercase() in setOf("POST", "PUT", "PATCH") -> ByteArray(0).toRequestBody(null)
    else -> null
  }
  val built = Request.Builder().url(url).method(method, payload).apply {
    for ((name, value) in headers) header(name, value)
  }.build()
  return BloomHttp.await(client.newCall(built)) { response ->
    val out = LinkedHashMap<String, String>()
    for (name in response.headers.names()) out[name.lowercase()] = response.headers(name).joinToString(", ")
    HTTPReply(response.code.toLong(), response.body?.string() ?: "", out)
  }
}

/** The `HTTPError` an error is (`as? HTTPError`, `catch let e as HTTPError`), or `null`. */
internal fun httpErrorFrom(error: Throwable): HTTPError? = (error as? BloomError)?.value as? HTTPError

/** `error.httpStatus`: an `HTTPError`'s status, or `null`. */
internal fun errorStatus(error: Throwable): Long? = httpErrorFrom(error)?.status

/** `error.httpBody`: an `HTTPError`'s body, or `null`. */
internal fun errorBody(error: Throwable): String? = httpErrorFrom(error)?.body
