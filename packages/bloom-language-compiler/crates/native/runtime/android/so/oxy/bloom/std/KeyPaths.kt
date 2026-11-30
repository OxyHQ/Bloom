// Swift's key paths (core15): `\.field` and `\T.field`, as the Kotlin backend emits them. A key
// path names its field (`name`, as the TypeScript backend's key path is the field's name) and reads
// it; a `WritableKeyPath` (a `var` field's) also writes it, as a value type writes: a copy of the
// root with that field changed (`copy(field = v)`, nested for `\.a.b`).
package so.oxy.bloom.std

open class KeyPath<Root, Value>(val name: String, private val read: (Root) -> Value) {
  /** `root[keyPath: k]`. */
  fun get(root: Root): Value = read(root)

  override fun equals(other: Any?): Boolean = other is KeyPath<*, *> && other.name == name

  override fun hashCode(): Int = name.hashCode()

  override fun toString(): String = "\\.$name"
}

class WritableKeyPath<Root, Value>(
  name: String,
  read: (Root) -> Value,
  private val write: (Root, Value) -> Root,
) : KeyPath<Root, Value>(name, read) {
  /** `root[keyPath: k] = value`: the root's copy with the field changed. */
  fun set(root: Root, value: Value): Root = write(root, value)
}
