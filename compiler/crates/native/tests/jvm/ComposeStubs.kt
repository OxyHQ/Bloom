// See JvmStubs.kt: the Compose names a pure-Bloom module's emitted Kotlin imports.
@file:Suppress("unused")

package androidx.compose.runtime

annotation class Immutable

@Target(AnnotationTarget.FUNCTION, AnnotationTarget.PROPERTY_GETTER, AnnotationTarget.TYPE)
annotation class Composable

interface ProvidableCompositionLocal<T> {
  val current: T
}

fun <T> compositionLocalOf(defaultFactory: () -> T): ProvidableCompositionLocal<T> =
  object : ProvidableCompositionLocal<T> {
    override val current: T get() = defaultFactory()
  }

/** Snapshot state, as a plain box: Std.kt's BloomInitState (an `@Observable` class's `var` its `init` writes) holds one. */
interface MutableState<T> {
  var value: T
}

fun <T> mutableStateOf(value: T): MutableState<T> =
  object : MutableState<T> {
    override var value: T = value
  }
