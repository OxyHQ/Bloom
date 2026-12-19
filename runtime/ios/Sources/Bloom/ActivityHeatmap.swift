// `ActivityHeatmap`'s day and grid on iOS with no UI in them (BloomUI's `Nodes/ActivityHeatmap.swift` draws it): the arithmetic of
// the DOM's `activity-heatmap.ts` and Android's `ActivityHeatmapGrid.kt`, held to the same vectors (`ActivityHeatmapTests`). Every
// date is read and counted in UTC, as epoch days, and the system clock is never read.

/// A day of `ActivityHeatmap` (`stdlib/Bloom/ActivityHeatmap.bloom`): its date (`YYYY-MM-DD`, read in UTC) and its count. The graph's
/// data is a list of them, and `.onPressDay` is given the day pressed as one.
public struct ActivityHeatmapDay: Equatable, Hashable, Sendable {
  public let date: String
  public let count: Int

  public init(date: String, count: Int) {
    self.date = date
    self.count = count
  }
}

/// A cell of the grid: its day (`YYYY-MM-DD`), its count and its level, or blank (a day after the end).
public struct HeatmapCell: Equatable, Sendable {
  public let date: String
  public let count: Int
  public let level: Int
  public let blank: Bool
}

/// The grid: its columns of seven cells, oldest first, and the month (0-11) each column starts in.
public struct HeatmapGrid: Equatable, Sendable {
  public let columns: [[HeatmapCell]]
  public let months: [Int]
}

/// The days since 1970-01-01 of a proleptic Gregorian date (Howard Hinnant's `days_from_civil`).
private func epochDay(year: Int, month: Int, day: Int) -> Int {
  let y = month <= 2 ? year - 1 : year
  let era = (y >= 0 ? y : y - 399) / 400
  let yoe = y - era * 400
  let mp = (month + 9) % 12
  let doy = (153 * mp + 2) / 5 + day - 1
  let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy
  return era * 146_097 + doe - 719_468
}

/// The year, month (1-12) and day of an epoch day (`civil_from_days`).
private func civil(_ days: Int) -> (year: Int, month: Int, day: Int) {
  let z = days + 719_468
  let era = (z >= 0 ? z : z - 146_096) / 146_097
  let doe = z - era * 146_097
  let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365
  let doy = doe - (365 * yoe + yoe / 4 - yoe / 100)
  let mp = (5 * doy + 2) / 153
  let day = doy - (153 * mp + 2) / 5 + 1
  let month = mp < 10 ? mp + 3 : mp - 9
  return (yoe + era * 400 + (month <= 2 ? 1 : 0), month, day)
}

/// The epoch day of a key's leading `YYYY-MM-DD` (a time after it is the same day), or none for anything else.
private func parseKey(_ key: String) -> Int? {
  let chars = Array(key.utf8.prefix(10))
  guard chars.count == 10, chars[4] == UInt8(ascii: "-"), chars[7] == UInt8(ascii: "-") else { return nil }
  func number(_ range: Range<Int>) -> Int? {
    var value = 0
    for c in chars[range] {
      guard c >= UInt8(ascii: "0"), c <= UInt8(ascii: "9") else { return nil }
      value = value * 10 + Int(c - UInt8(ascii: "0"))
    }
    return value
  }
  guard let y = number(0..<4), let m = number(5..<7), let d = number(8..<10), (1...12).contains(m), (1...31).contains(d) else {
    return nil
  }
  return epochDay(year: y, month: m, day: d)
}

private func pad(_ value: Int, _ width: Int) -> String {
  let text = String(value)
  return String(repeating: "0", count: max(0, width - text.count)) + text
}

private func formatKey(_ days: Int) -> String {
  let (y, m, d) = civil(days)
  return "\(pad(y, 4))-\(pad(m, 2))-\(pad(d, 2))"
}

/// The thresholds `count` meets: its index in the colour scale.
public func heatmapLevel(_ count: Int, _ levels: [Double]) -> Int {
  if count <= 0 { return 0 }
  var level = 0
  for threshold in levels {
    if Double(count) >= threshold { level += 1 } else { break }
  }
  return level
}

/// The grid the DOM draws for `data`: ending on `endDate` (else the latest day of the data; none at all is no grid), `days` days
/// back, the first column starting on `weekStart` (0 Sunday, 1 Monday); each cell's level among the sorted `levels`, clamped to
/// `steps - 1`.
public func heatmapGrid(
  _ data: [ActivityHeatmapDay], days: Int, endDate: String?, levels: [Double], weekStart: Int, steps: Int
) -> HeatmapGrid? {
  var counts: [Int: Int] = [:]
  var latest: Int?
  for entry in data {
    guard let day = parseKey(entry.date) else { continue }
    counts[day, default: 0] += entry.count
    if latest == nil || day > latest! { latest = day }
  }
  guard let end = endDate.flatMap(parseKey) ?? latest else { return nil }
  let total = max(1, days)
  let rawStart = end - (total - 1)
  // 0 Sunday … 6 Saturday, as the DOM's `getUTCDay` (1970-01-01 was a Thursday).
  let weekday = ((rawStart + 4) % 7 + 7) % 7
  let back = (weekday - weekStart + 7) % 7
  let start = rawStart - back
  let columnCount = (end - start + 1 + 6) / 7
  let sorted = levels.sorted()
  let columns = (0..<columnCount).map { c in
    (0..<7).map { r -> HeatmapCell in
      let day = start + c * 7 + r
      if day > end { return HeatmapCell(date: "", count: 0, level: 0, blank: true) }
      let count = counts[day] ?? 0
      return HeatmapCell(date: formatKey(day), count: count, level: min(heatmapLevel(count, sorted), steps - 1), blank: false)
    }
  }
  let months = (0..<columnCount).map { c in civil(start + c * 7).month - 1 }
  return HeatmapGrid(columns: columns, months: months)
}
