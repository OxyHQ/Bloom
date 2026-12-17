// `DeviceContacts` (DeviceContacts.bloom) on the web and in Node: a page cannot read an address book, so the module says so
// (`unavailable`) rather than answering with no contacts. The Contact Picker, where a browser has one, is the person picking contacts
// one by one, not a search an app runs. Pure: no React.

export function contactsAvailable(): boolean {
  return false;
}

export async function contactsSearch(_query: string, _limit: number): Promise<string[]> {
  return ['unavailable'];
}
