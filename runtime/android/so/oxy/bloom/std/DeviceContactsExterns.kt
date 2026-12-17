// `stdlib/Bloom/DeviceContacts.bloom`'s externs for the kotlin-compose backend: the address book through the app's `ContentResolver`
// (`ContactsContract`). The permission is asked by `DeviceContacts.bloom` (`Permissions.request(.contacts)`) before `contactsSearch`,
// which only checks it. A name is matched by the provider's own filter (`Contacts.CONTENT_FILTER_URI`, the query as a path segment,
// never SQL); an empty query lists the first contacts by name. The answer is the module's strings: `ok` then the name, the numbers
// and the addresses of each contact (the two lists joined by line breaks), or `denied` alone.
package so.oxy.bloom.std

import android.Manifest
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.ContactsContract
import androidx.core.content.ContextCompat
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** At most this many numbers and addresses a contact. */
private const val CONTACT_VALUES = 5

internal fun contactsAvailable(): Boolean = true

internal suspend fun contactsSearch(query: String, limit: Long): List<String> = withContext(Dispatchers.IO) {
  val context = BloomPlatform.context
  if (ContextCompat.checkSelfPermission(context, Manifest.permission.READ_CONTACTS) != PackageManager.PERMISSION_GRANTED) {
    return@withContext listOf("denied")
  }
  val resolver = context.contentResolver
  val source =
    if (query.isEmpty()) ContactsContract.Contacts.CONTENT_URI
    else Uri.withAppendedPath(ContactsContract.Contacts.CONTENT_FILTER_URI, Uri.encode(query))
  val people = mutableListOf<Pair<Long, String>>()
  resolver.query(
    source,
    arrayOf(ContactsContract.Contacts._ID, ContactsContract.Contacts.DISPLAY_NAME_PRIMARY),
    null,
    null,
    "${ContactsContract.Contacts.DISPLAY_NAME_PRIMARY} COLLATE LOCALIZED ASC",
  )?.use { rows ->
    while (rows.moveToNext() && people.size < limit) {
      people.add(rows.getLong(0) to (rows.getString(1) ?: ""))
    }
  }
  val out = mutableListOf("ok")
  for ((id, name) in people) {
    out.add(name)
    out.add(values(Phones.uri, Phones.number, Phones.owner, id).joinToString("\n"))
    out.add(values(Emails.uri, Emails.address, Emails.owner, id).joinToString("\n"))
  }
  out
}

private object Phones {
  val uri: Uri = ContactsContract.CommonDataKinds.Phone.CONTENT_URI
  val number: String = ContactsContract.CommonDataKinds.Phone.NUMBER
  val owner: String = ContactsContract.CommonDataKinds.Phone.CONTACT_ID
}

private object Emails {
  val uri: Uri = ContactsContract.CommonDataKinds.Email.CONTENT_URI
  val address: String = ContactsContract.CommonDataKinds.Email.ADDRESS
  val owner: String = ContactsContract.CommonDataKinds.Email.CONTACT_ID
}

/** A contact's values of one kind (its numbers, its addresses), each once, at most [CONTACT_VALUES]. */
private fun values(table: Uri, column: String, owner: String, id: Long): List<String> {
  val found = LinkedHashSet<String>()
  BloomPlatform.context.contentResolver.query(table, arrayOf(column), "$owner = ?", arrayOf(id.toString()), null)?.use { rows ->
    while (rows.moveToNext() && found.size < CONTACT_VALUES) {
      rows.getString(0)?.replace("\n", " ")?.trim()?.takeIf { it.isNotEmpty() }?.let(found::add)
    }
  }
  return found.toList()
}
