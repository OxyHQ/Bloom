// BloomGO's loader (ADR 0005, D4): fetches a project from the dev server `bloom run go` starts
// (compiler crates/bloomc/src/bloomgo.rs), checks it as a device must, and waits for its next save.
// The VM gets the verified bytes and decodes the IR; nothing here runs project code.
//
// The server answers four things, all `GET`, all behind the session's token (`Authorization:
// Bearer`): `/manifest.json`, `/ir/<sha256>.blir`, `/poll?rev=N` (a long poll). The loader talks only
// to the host and port of its link, and asks only for the paths a manifest names after checking they
// are `ir/<sha256>.blir`, so a manifest cannot send it anywhere else. A module is checked against
// the manifest's size and SHA-256 before anything uses it, and a module whose hash the loader
// already holds is not downloaded again, so a save fetches only what changed.
package so.oxy.bloom.go

import java.net.HttpURLConnection
import java.security.MessageDigest

/** `bloomgo://host:port/session#token`, what the QR code and the pasted link hold. */
class BloomGoLink(val host: String, val port: Int, val session: String, val token: String) {
  val baseUrl: String get() = "http://${if (host.contains(':')) "[$host]" else host}:$port"

  companion object {
    private val HOST = Regex("^[A-Za-z0-9.-]{1,253}$")
    private val IPV6 = Regex("^[0-9A-Fa-f:.]{2,45}$")
    private val SESSION = Regex("^[A-Za-z0-9_-]{1,128}$")
    private val TOKEN = Regex("^[A-Za-z0-9]{16,128}$")

    fun parse(text: String): BloomGoLink {
      val link = text.trim()
      if (!link.startsWith("bloomgo://")) throw BloomGoError("not an bloomgo:// link")
      val parts = link.removePrefix("bloomgo://").split('#', limit = 2)
      if (parts.size != 2) throw BloomGoError("the link has no token")
      val (before, token) = parts
      if (!TOKEN.matches(token)) throw BloomGoError("the link's token is not one this BloomGO issues")
      val slash = before.indexOf('/')
      if (slash < 0) throw BloomGoError("the link has no session")
      val authority = before.substring(0, slash)
      val session = before.substring(slash + 1)
      if (!SESSION.matches(session)) throw BloomGoError("the link's session is malformed")
      val host: String
      val portText: String
      if (authority.startsWith("[")) {
        val close = authority.indexOf(']')
        if (close < 0 || authority.getOrNull(close + 1) != ':') throw BloomGoError("the link's address is malformed")
        host = authority.substring(1, close)
        portText = authority.substring(close + 2)
        if (!IPV6.matches(host)) throw BloomGoError("the link's host is malformed")
      } else {
        val colon = authority.lastIndexOf(':')
        if (colon < 0) throw BloomGoError("the link has no port")
        host = authority.substring(0, colon)
        portText = authority.substring(colon + 1)
        if (!HOST.matches(host)) throw BloomGoError("the link's host is malformed")
      }
      val port = portText.toIntOrNull()?.takeIf { it in 1..65535 } ?: throw BloomGoError("the link's port is not a port")
      return BloomGoLink(host, port, session, token)
    }
  }
}

/** A project that checked out: its manifest and each module's bytes by name. */
class BloomGoBundle(val manifest: BloomGoManifest, val modules: Map<String, ByteArray>, val etag: String?)

/**
 * Who is asking, which `bloom run go` shows in the developer's terminal ("Pixel 10 Pro (android)"):
 * the name the person gave the device or its model, and `android` or `ios`. It is sent with the
 * poll only, lives in the server's memory while the poll is open and is never written anywhere.
 */
class BloomGoDevice(val name: String, val platform: String)

/** What `/poll` said: the server's revision, and whether its last compile failed (and why). */
class BloomGoPoll(val revision: Long, val failing: Boolean, val error: String?)

class BloomGoLoader(
  val link: BloomGoLink,
  private val supported: Long = BLOOMGO_RUNTIME,
  private val connectTimeoutMs: Int = 5_000,
  private val readTimeoutMs: Int = 15_000,
  /** How long a poll may wait: longer than the server's 25 seconds. */
  private val pollTimeoutMs: Int = 35_000,
  /** Named in every poll, so the developer's terminal can say who is connected. */
  private val device: BloomGoDevice? = null,
) {
  private var held: BloomGoBundle? = null
  private val byHash = HashMap<String, ByteArray>()

  /** How many module downloads this loader has made (for tests and the project bar). */
  var downloads: Int = 0
    private set

  private class Reply(val code: Int, val body: ByteArray, val etag: String?)

  private fun get(path: String, limit: Long, timeoutMs: Int, ifNoneMatch: String? = null): Reply {
    val url = java.net.URI(link.baseUrl + path).toURL()
    val connection = try {
      url.openConnection() as HttpURLConnection
    } catch (e: java.io.IOException) {
      throw BloomGoError("cannot open ${link.host}:${link.port}: ${e.message}")
    }
    try {
      connection.requestMethod = "GET"
      connection.instanceFollowRedirects = false
      connection.connectTimeout = connectTimeoutMs
      connection.readTimeout = timeoutMs
      connection.setRequestProperty("Authorization", "Bearer ${link.token}")
      connection.setRequestProperty("Accept-Encoding", "identity")
      if (ifNoneMatch != null) connection.setRequestProperty("If-None-Match", ifNoneMatch)
      val code = try {
        connection.responseCode
      } catch (e: java.io.IOException) {
        throw BloomGoError("cannot reach ${link.host}:${link.port}: ${e.message}")
      }
      val stream = if (code in 200..299) connection.inputStream else connection.errorStream
      val body = stream?.use { readLimited(it, limit) } ?: ByteArray(0)
      return Reply(code, body, connection.getHeaderField("ETag"))
    } catch (e: java.io.IOException) {
      throw BloomGoError("lost ${link.host}:${link.port}: ${e.message}")
    } finally {
      connection.disconnect()
    }
  }

  private fun readLimited(input: java.io.InputStream, limit: Long): ByteArray {
    val out = java.io.ByteArrayOutputStream()
    val buffer = ByteArray(16 * 1024)
    var total = 0L
    while (true) {
      val n = input.read(buffer)
      if (n < 0) break
      total += n
      if (total > limit) throw BloomGoError("the server sent more than $limit bytes")
      out.write(buffer, 0, n)
    }
    return out.toByteArray()
  }

  private fun form(text: String): String = java.net.URLEncoder.encode(text, "UTF-8")

  private fun refuse(path: String, reply: Reply): Nothing {
    val why = when (reply.code) {
      401 -> "the session's token was refused: scan the QR code again"
      403 -> "the server refused this request"
      404 -> "$path is not there: the project may have been rebuilt"
      else -> "the server answered ${reply.code}"
    }
    throw BloomGoError(why)
  }

  /**
   * Fetches the manifest and every module not already held, and checks them. The same revision as
   * the last call comes back from memory (the server's 304). Throws [BloomGoError] with the first
   * thing wrong; the bundle held before stays.
   */
  fun load(): BloomGoBundle {
    val previous = held
    val reply = get("/manifest.json", 1L shl 20, readTimeoutMs, previous?.etag)
    if (reply.code == 304 && previous != null) return previous
    if (reply.code != 200) refuse("/manifest.json", reply)
    val manifest = parseBloomGoManifest(reply.body, supported)
    val modules = LinkedHashMap<String, ByteArray>()
    for (m in manifest.modules) {
      val cached = byHash[m.sha256]
      val bytes = cached ?: fetchModule(m)
      modules[m.name] = bytes
    }
    byHash.keys.retainAll(manifest.modules.map { it.sha256 }.toSet())
    val bundle = BloomGoBundle(manifest, modules, reply.etag)
    held = bundle
    return bundle
  }

  private fun fetchModule(m: BloomGoModule): ByteArray {
    val reply = get("/" + m.path, m.size + 1, readTimeoutMs)
    if (reply.code != 200) refuse("module `${m.name}`", reply)
    downloads++
    if (reply.body.size.toLong() != m.size) {
      throw BloomGoError("module `${m.name}`: ${reply.body.size} bytes, the manifest says ${m.size}")
    }
    val sha = MessageDigest.getInstance("SHA-256").digest(reply.body).joinToString("") { "%02x".format(it) }
    if (sha != m.sha256) throw BloomGoError("module `${m.name}`: its hash is not the manifest's: refused")
    byHash[m.sha256] = reply.body
    return reply.body
  }

  /**
   * Waits until the server's revision is above `revision` (or its compile status changes from
   * `failing`), up to the server's long-poll window, and says what it is.
   */
  fun poll(revision: Long, failing: Boolean = false): BloomGoPoll {
    val query = "rev=$revision" + (if (failing) "&error=1" else "") + (device?.let { "&device=${form(it.name)}&platform=${form(it.platform)}" } ?: "")
    val reply = get("/poll?$query", 64L * 1024, pollTimeoutMs)
    if (reply.code != 200) refuse("/poll", reply)
    @Suppress("UNCHECKED_CAST")
    val body = BloomGoJson.parse(String(reply.body, Charsets.UTF_8)) as? Map<String, Any?>
      ?: throw BloomGoError("the poll answer is not a JSON object")
    return BloomGoPoll(
      revision = body["revision"] as? Long ?: throw BloomGoError("the poll answer has no revision"),
      failing = body["failing"] as? Boolean ?: false,
      error = body["error"] as? String,
    )
  }
}
