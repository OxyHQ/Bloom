// Swift's in-place writes to arrays and dictionaries (core15's copy-on-write). Bloom's arrays and
// dictionaries are values: a `var` that writes its own (the checker's `copy_on_write` analysis)
// holds a MutableList/MutableMap, copied where it escapes, so n writes take O(n), as on the
// TypeScript backend. Each member is the TypeScript runtime's (`$removeAt`, `$sortBy`, …), with its
// range checks, under a `bloom` name so Kotlin's own (`removeLast`, which Android before API 35
// resolves to Java 21's missing `List.removeLast`) is never picked instead.
package so.oxy.bloom.std

/** `xs[i] = v` with Bloom's `Int` index. */
operator fun <T> MutableList<T>.set(index: Long, element: T) {
  set(index.toInt(), element)
}

/** Swift's `Array(repeating: v, count: n)`: `n` copies of `v`, which was evaluated once. */
fun <T> arrayRepeating(value: T, count: Long): MutableList<T> {
  require(count >= 0) { "Can't construct Array with count < 0" }
  return MutableList(count.toInt()) { value }
}

/** An `inout` parameter: the caller's place, read and written as `value`, written back on return. */
class InOut<T>(@JvmField var value: T)

fun <T> MutableList<T>.bloomAppend(element: T) {
  add(element)
}

fun <T> MutableList<T>.bloomAppendContentsOf(elements: Collection<T>) {
  // `xs.append(contentsOf: xs)`: ArrayList copies its argument first.
  addAll(elements)
}

fun <T> MutableList<T>.bloomInsert(element: T, at: Long) {
  if (at < 0 || at > size) throw IndexOutOfBoundsException("Index out of range: $at is not in 0...$size")
  add(at.toInt(), element)
}

fun <T> MutableList<T>.bloomRemoveAt(at: Long): T {
  if (at < 0 || at >= size) throw IndexOutOfBoundsException("Index out of range: $at is not in 0..<$size")
  return removeAt(at.toInt())
}

fun <T> MutableList<T>.bloomRemoveFirst(): T {
  if (isEmpty()) throw NoSuchElementException("Can't remove the first element of an empty array")
  return removeAt(0)
}

fun <T> MutableList<T>.bloomRemoveLast(): T {
  if (isEmpty()) throw NoSuchElementException("Can't remove the last element of an empty array")
  return removeAt(size - 1)
}

fun <T> MutableList<T>.bloomRemoveFirstN(k: Long) {
  if (k < 0 || k > size) throw IndexOutOfBoundsException("Can't remove $k elements of $size")
  subList(0, k.toInt()).clear()
}

fun <T> MutableList<T>.bloomRemoveLastN(k: Long) {
  if (k < 0 || k > size) throw IndexOutOfBoundsException("Can't remove $k elements of $size")
  subList(size - k.toInt(), size).clear()
}

fun <T> MutableList<T>.bloomPopLast(): T? = if (isEmpty()) null else removeAt(size - 1)

fun <T> MutableList<T>.bloomRemoveAll() {
  clear()
}

fun <T> MutableList<T>.bloomRemoveAllWhere(remove: (T) -> Boolean) {
  var kept = 0
  for (i in 0 until size) {  // not the std's `indices` (a LongRange of Bloom's Int)
    val item = this[i]
    if (!remove(item)) this[kept++] = item
  }
  subList(kept, size).clear()
}

fun <T> MutableList<T>.bloomSwapAt(i: Long, j: Long) {
  if (i < 0 || i >= size || j < 0 || j >= size) {
    throw IndexOutOfBoundsException("Index out of range: $i, $j in 0..<$size")
  }
  val item = this[i.toInt()]
  this[i.toInt()] = this[j.toInt()]
  this[j.toInt()] = item
}

/** The natural order (`Int`, `Double`, `String`, `Date`), stable as JavaScript's sort. */
fun <T : Comparable<T>> MutableList<T>.bloomSort() {
  sort()
}

/** `sort(by: before)`, stable as JavaScript's sort, with the TypeScript runtime's comparator. */
fun <T> MutableList<T>.bloomSortBy(before: (T, T) -> Boolean) {
  sortWith { a, b -> if (before(a, b)) -1 else if (before(b, a)) 1 else 0 }
}

fun <T> MutableList<T>.bloomReverse() {
  reverse()
}

// A `Set`'s mutating members (Swift's), in place on its owned storage.
fun <T> MutableSet<T>.bloomInsert(element: T) {
  add(element)
}

fun <T> MutableSet<T>.bloomRemove(element: T): T? = if (remove(element)) element else null

fun <T> MutableSet<T>.bloomFormUnion(other: Iterable<T>) {
  addAll(other)
}

fun <T> MutableSet<T>.bloomFormIntersection(other: Iterable<T>) {
  retainAll(other.toSet())
}

fun <T> MutableSet<T>.bloomSubtract(other: Iterable<T>) {
  removeAll(other.toSet())
}

fun <T> MutableSet<T>.bloomRemoveAll() {
  clear()
}

fun <K, V> MutableMap<K, V>.bloomRemoveAll() {
  clear()
}

fun <K, V> MutableMap<K, V>.bloomRemoveValue(forKey: K): V? = remove(forKey)

fun <K, V> MutableMap<K, V>.bloomUpdateValue(value: V, forKey: K): V? = put(forKey, value)

/** `xs[1..<3]`, `xs[r]` (Swift's slice, a new list here): the elements at the range's indices. */
fun <T> List<T>.bloomSlice(range: LongRange): List<T> = subList(range.first.toInt(), (range.last + 1).toInt()).toList()

/**
 * A `[Double: V]` (Swift's `Double` key, as the TypeScript backend's `KeyedMap`): `-0.0` is the key
 * `0.0`, and each `NaN` written is a key of its own that no lookup finds, where Kotlin's `Map`
 * compares `Double`s by `equals` (`-0.0 != 0.0`, `NaN == NaN`). Insertion-ordered, as Swift's
 * dictionaries are not but every Bloom backend's are.
 */
class DoubleKeyMap<V>() : AbstractMutableMap<Double, V>() {
  private class NaNKey

  private val store = LinkedHashMap<Any, MutableMap.MutableEntry<Double, V>>()

  constructor(from: Map<Double, V>) : this() {
    for ((k, v) in from) put(k, v)
  }

  private fun slot(key: Double): Any = if (key.isNaN()) NaNKey() else if (key == 0.0) 0.0 else key

  private class Entry<V>(override val key: Double, override var value: V) : MutableMap.MutableEntry<Double, V> {
    override fun setValue(newValue: V): V = value.also { value = newValue }
  }

  override fun put(key: Double, value: V): V? {
    val at = slot(key)
    val old = store[at]
    if (old != null) return old.setValue(value)
    store[at] = Entry(key, value)
    return null
  }

  override fun get(key: Double): V? = if (key.isNaN()) null else store[slot(key)]?.value

  override fun containsKey(key: Double): Boolean = !key.isNaN() && store.containsKey(slot(key))

  override fun remove(key: Double): V? = if (key.isNaN()) null else store.remove(slot(key))?.value

  override val entries: MutableSet<MutableMap.MutableEntry<Double, V>>
    get() = object : AbstractMutableSet<MutableMap.MutableEntry<Double, V>>() {
      override val size: Int get() = store.size

      override fun add(element: MutableMap.MutableEntry<Double, V>): Boolean {
        put(element.key, element.value)
        return true
      }

      override fun iterator(): MutableIterator<MutableMap.MutableEntry<Double, V>> = store.values.iterator()
    }
}

/** A `[Double: V]` literal. */
fun <V> doubleKeyMapOf(vararg pairs: Pair<Double, V>): DoubleKeyMap<V> = DoubleKeyMap<V>().also { m -> pairs.forEach { m[it.first] = it.second } }

/** A `[Double: V]` copied (a value): a `DoubleKeyMap` of its own. */
fun <V> Map<Double, V>.toDoubleKeyMap(): DoubleKeyMap<V> = DoubleKeyMap(this)
