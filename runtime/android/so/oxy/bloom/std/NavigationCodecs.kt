// Navigation.bloom's `HistoryEntry` and `NavigationHistory` are `Codable`: their coders, as the emitter derives a struct's (`X__decode(value, at)`,
// `X__encode(value)`), over the runtime's own types (`so.oxy.bloom.ui`'s, since Navigation.bloom is the runtime's stack and not compiled). A host saves a
// panel's history with them (the Deck's `DeckPartRecord.history`).
package so.oxy.bloom.std

import so.oxy.bloom.ui.HistoryEntry
import so.oxy.bloom.ui.NavigationHistory

fun HistoryEntry__decode(value: JSONValue, at: String): HistoryEntry =
  HistoryEntry(
    String__decode(jsonField(value, "key", at), "HistoryEntry.key"),
    String__decode(jsonField(value, "path", at), "HistoryEntry.path"),
  )

fun HistoryEntry__encode(value: HistoryEntry): JSONValue =
  jsonObject(mapOf("key" to String__encode(value.key), "path" to String__encode(value.path)))

val HistoryEntry__self: Codec<HistoryEntry> = Codec(::HistoryEntry__decode, ::HistoryEntry__encode)

fun NavigationHistory__decode(value: JSONValue, at: String): NavigationHistory =
  NavigationHistory(
    Array__decoder(::HistoryEntry__decode)(jsonField(value, "entries", at), "NavigationHistory.entries"),
    Int__decode(jsonField(value, "index", at), "NavigationHistory.index"),
  )

fun NavigationHistory__encode(value: NavigationHistory): JSONValue =
  jsonObject(
    mapOf(
      "entries" to Array__encoder(::HistoryEntry__encode)(value.entries),
      "index" to Int__encode(value.index),
    ),
  )

val NavigationHistory__self: Codec<NavigationHistory> = Codec(::NavigationHistory__decode, ::NavigationHistory__encode)
