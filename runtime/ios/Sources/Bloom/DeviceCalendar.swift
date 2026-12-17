// Bloom (device): DeviceCalendar.bloom on iOS, the events of every calendar on the device: EventKit's
// `EKEventStore.events(matching:)` (a repeating event once for each time it happens in the range) behind
// `Permissions.request(.calendar)`, with `NSCalendarsFullAccessUsageDescription` in the app's Info.plist. Where there is no EventKit
// (Linux, a server) the module is `.unavailable`.
import Foundation

#if canImport(EventKit)
import EventKit
#endif

/// One time an event of the device's calendars happens.
public struct CalendarEvent: Equatable, Hashable, Sendable {
  /// Its title, as written (empty when it has none).
  public let title: String
  public let start: Date
  public let end: Date
  /// Whether it lasts whole days.
  public let allDay: Bool
  /// Where it happens, as written (empty when it says nowhere).
  public let location: String
  /// The name of the calendar it is in.
  public let calendar: String

  public init(title: String, start: Date, end: Date, allDay: Bool, location: String, calendar: String) {
    self.title = title
    self.start = start
    self.end = end
    self.allDay = allDay
    self.location = location
    self.calendar = calendar
  }
}

/// Why `DeviceCalendar.events` gave no events.
public enum DeviceCalendarError: Error, Equatable, Hashable, Sendable {
  /// The person did not allow the calendars.
  case denied
  /// The platform has no calendars an app may read.
  case unavailable
}

/// The device's calendars.
public enum DeviceCalendar {
  /// The events overlapping `from`…`to`, in the order they start, at most `limit` (1 to 500). Asks for the calendar permission first
  /// when the person can still be asked. An empty range (`to` not after `from`) has none.
  public static func events(from: Date, to: Date, limit: Int = 100) async throws -> [CalendarEvent] {
    #if canImport(EventKit)
    let answer = await Permissions.request(.calendar)
    if answer != .granted { throw DeviceCalendarError.denied }
    if to <= from { return [] }
    let bounded = Swift.max(1, Swift.min(500, limit))
    return await Task.detached(priority: .userInitiated) {
      let store = EKEventStore()
      let predicate = store.predicateForEvents(withStart: from, end: to, calendars: nil)
      return store.events(matching: predicate)
        .sorted { $0.startDate < $1.startDate }
        .prefix(bounded)
        .map { event in
          CalendarEvent(
            title: event.title ?? "",
            start: event.startDate,
            end: event.endDate,
            allDay: event.isAllDay,
            location: event.location ?? "",
            calendar: event.calendar?.title ?? ""
          )
        }
    }.value
    #else
    _ = (from, to, limit)
    throw DeviceCalendarError.unavailable
    #endif
  }
}
