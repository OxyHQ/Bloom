// `DeviceCalendar` (DeviceCalendar.bloom) on the web and in Node: a page cannot read the device's calendars, so the module says so
// (`unavailable`) rather than answering with no events. Pure: no React.

export function calendarAvailable(): boolean {
  return false;
}

export async function calendarEvents(
  _fromMs: number,
  _toMs: number,
  _limit: number,
): Promise<string[]> {
  return ['unavailable'];
}
