// The Compose state names the Localization externs use, for the JVM harness.
@file:Suppress("unused")
package androidx.compose.runtime
interface MutableState<T> { var value: T }
fun <T> mutableStateOf(value: T): MutableState<T> = object : MutableState<T> { override var value: T = value }
operator fun <T> MutableState<T>.getValue(thisObj: Any?, property: kotlin.reflect.KProperty<*>): T = value
operator fun <T> MutableState<T>.setValue(thisObj: Any?, property: kotlin.reflect.KProperty<*>, value: T) { this.value = value }
