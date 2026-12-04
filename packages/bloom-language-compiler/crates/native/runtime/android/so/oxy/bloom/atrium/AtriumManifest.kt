// An Atrium manifest (`bloom-atrium/1`, ADR 0005, D6) as a device checks it: the same rules as
// `bloom_ir::atrium::verify` in the compiler (crates/ir/src/atrium.rs), which writes it. Only the
// manifest's shape is checked here; each module's size and hash are the loader's, and its IR is
// decoded and verified by the VM.
package so.oxy.bloom.atrium

/** The highest runtime catalog (`atriumRuntime`) this Atrium has. */
const val ATRIUM_RUNTIME: Long = 1

/** The largest module a device accepts, as the compiler's `MAX_MODULE`. */
const val ATRIUM_MAX_MODULE: Long = 16L shl 20

/** The most modules a manifest may list, as the compiler's `MAX_MODULES`. */
const val ATRIUM_MAX_MODULES: Int = 4096

class AtriumModule(val name: String, val path: String, val sha256: String, val size: Long)

class AtriumManifest(
  val project: String,
  val version: String,
  val entryModule: String,
  val entryView: String,
  val revision: Long,
  /** `dev` (a development session, unsigned) or `preview` (published, signed). */
  val kind: String,
  val session: String,
  val modules: List<AtriumModule>,
)

/** The path a module is served at: named by the SHA-256 of what it holds. */
fun atriumModulePath(sha256: String): String = "ir/$sha256.blir"

private val HEX64 = Regex("^[0-9a-f]{64}$")

@Suppress("UNCHECKED_CAST")
private fun Map<String, Any?>.obj(key: String, what: String): Map<String, Any?> =
  this[key] as? Map<String, Any?> ?: throw AtriumError("the manifest names no $what")

private fun Map<String, Any?>.text(key: String, what: String): String =
  this[key] as? String ?: throw AtriumError("the manifest names no $what")

/** Checks `bytes` as a manifest this Atrium can run (`supported`: the highest runtime it has). */
fun parseAtriumManifest(bytes: ByteArray, supported: Long = ATRIUM_RUNTIME): AtriumManifest {
  val text = try {
    Charsets.UTF_8.newDecoder().decode(java.nio.ByteBuffer.wrap(bytes)).toString()
  } catch (e: java.nio.charset.CharacterCodingException) {
    throw AtriumError("the manifest is not UTF-8")
  }
  @Suppress("UNCHECKED_CAST")
  val m = AtriumJson.parse(text) as? Map<String, Any?> ?: throw AtriumError("the manifest is not a JSON object")
  if (m["format"] != "bloom-atrium") throw AtriumError("not a bloom-atrium manifest")
  if (m["version"] != 1L) throw AtriumError("manifest version ${m["version"]}: this reads 1")
  val runtime = m.obj("runtime", "runtime")
  val needs = runtime["atrium"] as? Long ?: throw AtriumError("the manifest names no Atrium runtime")
  if (needs > supported) {
    throw AtriumError("this project needs Atrium runtime $needs; this Atrium has $supported: update Atrium")
  }
  if (needs < 1) throw AtriumError("Atrium runtime $needs does not exist")
  val ir = runtime.text("ir", "IR version")
  if (ir.substringBefore('.') != "1") throw AtriumError("IR $ir: this reads 1.x")
  val entries = m["modules"] as? List<*> ?: throw AtriumError("the manifest lists no modules")
  if (entries.isEmpty()) throw AtriumError("the manifest lists no modules")
  if (entries.size > ATRIUM_MAX_MODULES) {
    throw AtriumError("the manifest lists ${entries.size} modules; the most is $ATRIUM_MAX_MODULES")
  }
  val entry = m.obj("entry", "entry")
  val entryModule = entry.text("module", "entry module")
  val entryView = entry.text("view", "entry view")
  val source = m.obj("source", "source")
  val kind = source.text("kind", "source kind")
  if (kind != "dev" && kind != "preview") throw AtriumError("source kind `$kind`: not dev or preview")
  val project = m.obj("project", "project")
  val modules = ArrayList<AtriumModule>()
  val seen = HashSet<String>()
  for (raw in entries) {
    @Suppress("UNCHECKED_CAST")
    val e = raw as? Map<String, Any?> ?: throw AtriumError("a module entry is not an object")
    val name = e["name"] as? String ?: throw AtriumError("a module entry has no name")
    val path = e["path"] as? String ?: throw AtriumError("module `$name` has no path")
    val sha = e["sha256"] as? String ?: throw AtriumError("module `$name` has no sha256")
    val size = e["size"] as? Long ?: throw AtriumError("module `$name` has no size")
    if (e["encoding"] != "identity") throw AtriumError("module `$name`: encoding ${e["encoding"]} is not supported")
    if (!HEX64.matches(sha)) throw AtriumError("module `$name`: its sha256 is not a SHA-256")
    if (path != atriumModulePath(sha)) throw AtriumError("module `$name`: its path is not the one its hash names")
    if (size < 0 || size > ATRIUM_MAX_MODULE) throw AtriumError("module `$name`: $size bytes; the most is $ATRIUM_MAX_MODULE")
    if (!seen.add(name)) throw AtriumError("module `$name` is listed twice")
    modules.add(AtriumModule(name, path, sha, size))
  }
  if (entryModule !in seen) throw AtriumError("the entry module `$entryModule` is not in the bundle")
  return AtriumManifest(
    project = project.text("name", "project name"),
    version = project["version"] as? String ?: "0.0.0",
    entryModule = entryModule,
    entryView = entryView,
    revision = (m["revision"] as? Long ?: 0L).coerceAtLeast(0),
    kind = kind,
    session = source["session"] as? String ?: "",
    modules = modules,
  )
}
