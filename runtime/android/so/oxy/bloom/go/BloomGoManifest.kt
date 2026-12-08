// A BloomGO manifest (`bloom-go/1`, ADR 0005, D6) as a device checks it: the same rules as
// `bloom_ir::bloomgo::verify` in the compiler (crates/ir/src/bloomgo.rs), which writes it. Only the
// manifest's shape is checked here; each module's size and hash are the loader's, and its IR is
// decoded and verified by the VM.
package so.oxy.bloom.go

/** The highest runtime catalog (`bloomGoRuntime`) this BloomGO has. */
const val BLOOMGO_RUNTIME: Long = 1

/** The largest module a device accepts, as the compiler's `MAX_MODULE`. */
const val BLOOMGO_MAX_MODULE: Long = 16L shl 20

/** The most modules a manifest may list, as the compiler's `MAX_MODULES`. */
const val BLOOMGO_MAX_MODULES: Int = 4096

class BloomGoModule(val name: String, val path: String, val sha256: String, val size: Long)

class BloomGoManifest(
  val project: String,
  val version: String,
  val entryModule: String,
  val entryView: String,
  val revision: Long,
  /** `dev` (a development session, unsigned) or `preview` (published, signed). */
  val kind: String,
  val session: String,
  val modules: List<BloomGoModule>,
)

/** The path a module is served at: named by the SHA-256 of what it holds. */
fun bloomGoModulePath(sha256: String): String = "ir/$sha256.blir"

private val HEX64 = Regex("^[0-9a-f]{64}$")

@Suppress("UNCHECKED_CAST")
private fun Map<String, Any?>.obj(key: String, what: String): Map<String, Any?> =
  this[key] as? Map<String, Any?> ?: throw BloomGoError("the manifest names no $what")

private fun Map<String, Any?>.text(key: String, what: String): String =
  this[key] as? String ?: throw BloomGoError("the manifest names no $what")

/** Checks `bytes` as a manifest this BloomGO can run (`supported`: the highest runtime it has). */
fun parseBloomGoManifest(bytes: ByteArray, supported: Long = BLOOMGO_RUNTIME): BloomGoManifest {
  val text = try {
    Charsets.UTF_8.newDecoder().decode(java.nio.ByteBuffer.wrap(bytes)).toString()
  } catch (e: java.nio.charset.CharacterCodingException) {
    throw BloomGoError("the manifest is not UTF-8")
  }
  @Suppress("UNCHECKED_CAST")
  val m = BloomGoJson.parse(text) as? Map<String, Any?> ?: throw BloomGoError("the manifest is not a JSON object")
  if (m["format"] != "bloom-go") throw BloomGoError("not a bloom-go manifest")
  if (m["version"] != 1L) throw BloomGoError("manifest version ${m["version"]}: this reads 1")
  val runtime = m.obj("runtime", "runtime")
  val needs = runtime["bloomgo"] as? Long ?: throw BloomGoError("the manifest names no BloomGO runtime")
  if (needs > supported) {
    throw BloomGoError("this project needs BloomGO runtime $needs; this BloomGO has $supported: update BloomGO")
  }
  if (needs < 1) throw BloomGoError("BloomGO runtime $needs does not exist")
  val ir = runtime.text("ir", "IR version")
  if (ir.substringBefore('.') != "1") throw BloomGoError("IR $ir: this reads 1.x")
  val entries = m["modules"] as? List<*> ?: throw BloomGoError("the manifest lists no modules")
  if (entries.isEmpty()) throw BloomGoError("the manifest lists no modules")
  if (entries.size > BLOOMGO_MAX_MODULES) {
    throw BloomGoError("the manifest lists ${entries.size} modules; the most is $BLOOMGO_MAX_MODULES")
  }
  val entry = m.obj("entry", "entry")
  val entryModule = entry.text("module", "entry module")
  val entryView = entry.text("view", "entry view")
  val source = m.obj("source", "source")
  val kind = source.text("kind", "source kind")
  if (kind != "dev" && kind != "preview") throw BloomGoError("source kind `$kind`: not dev or preview")
  val project = m.obj("project", "project")
  val modules = ArrayList<BloomGoModule>()
  val seen = HashSet<String>()
  for (raw in entries) {
    @Suppress("UNCHECKED_CAST")
    val e = raw as? Map<String, Any?> ?: throw BloomGoError("a module entry is not an object")
    val name = e["name"] as? String ?: throw BloomGoError("a module entry has no name")
    val path = e["path"] as? String ?: throw BloomGoError("module `$name` has no path")
    val sha = e["sha256"] as? String ?: throw BloomGoError("module `$name` has no sha256")
    val size = e["size"] as? Long ?: throw BloomGoError("module `$name` has no size")
    if (e["encoding"] != "identity") throw BloomGoError("module `$name`: encoding ${e["encoding"]} is not supported")
    if (!HEX64.matches(sha)) throw BloomGoError("module `$name`: its sha256 is not a SHA-256")
    if (path != bloomGoModulePath(sha)) throw BloomGoError("module `$name`: its path is not the one its hash names")
    if (size < 0 || size > BLOOMGO_MAX_MODULE) throw BloomGoError("module `$name`: $size bytes; the most is $BLOOMGO_MAX_MODULE")
    if (!seen.add(name)) throw BloomGoError("module `$name` is listed twice")
    modules.add(BloomGoModule(name, path, sha, size))
  }
  if (entryModule !in seen) throw BloomGoError("the entry module `$entryModule` is not in the bundle")
  return BloomGoManifest(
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
