---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- `DeviceContacts.search(_:limit:)` and `DeviceCalendar.events(from:to:limit:)` in the standard library: the device's address book
  (each contact's name, phone numbers and email addresses, matched by name) and the events of its calendars in a range (a repeating
  event once for each time it happens; title, start, end, all day, location, calendar), each after asking for its permission
  (`Permission.calendar` is new), throwing `.denied` when the person did not allow it and `.unavailable` where the platform has
  none to read (the web). Android reads `ContactsContract` and `CalendarContract.Instances`; iOS the Contacts framework and
  EventKit. An Android app that uses one declares `READ_CONTACTS` or `READ_CALENDAR`, and an iOS app writes
  `NSContactsUsageDescription` or `NSCalendarsFullAccessUsageDescription`, only then. No call log or SMS is read (Play keeps
  them for the default phone and messages apps): a call or a message goes to the system's app with `openURL("tel:…")`,
  `openURL("sms:…")`.
