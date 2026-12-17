/**
 * `DeviceContacts` and `DeviceCalendar` on the web (`stdlib/Bloom/device-contacts.ts`, `device-calendar.ts`): a page reads neither the
 * address book nor the calendars, so each module says `unavailable` (the Bloom side throws `.unavailable`) instead of answering with
 * nothing, and the permission prompts answer `denied` for both without asking.
 */
import { calendarAvailable, calendarEvents } from '../../stdlib/Bloom/device-calendar';
import { contactsAvailable, contactsSearch } from '../../stdlib/Bloom/device-contacts';
import { permissionRequest, permissionStatus } from '../../stdlib/Bloom/permission-prompts';

describe('the device’s contacts and calendars on the web', () => {
  it('are unavailable, never an empty answer', async () => {
    expect(contactsAvailable()).toBe(false);
    expect(calendarAvailable()).toBe(false);
    await expect(contactsSearch('Ana', 10)).resolves.toEqual(['unavailable']);
    await expect(calendarEvents(0, 86_400_000, 10)).resolves.toEqual(['unavailable']);
  });

  it('are denied by the permission prompts without asking', async () => {
    for (const name of ['contacts', 'calendar']) {
      await expect(permissionStatus(name)).resolves.toBe('denied');
      await expect(permissionRequest(name)).resolves.toBe('denied');
    }
  });
});
