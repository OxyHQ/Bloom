// `Permissions` (Permissions.bloom) on the web and in Node: the browser's own. The Permissions API answers
// `status` without asking (`granted`, `denied`, `prompt`); `request` shows the prompt each capability's own API
// shows (the camera and the microphone through `getUserMedia`, location through `geolocation`, notifications through
// `Notification.requestPermission`). A browser has no permission for photos (the picker is the permission) and none a page
// can ask for contacts or calendars: `photos` is always granted, `contacts` and `calendar` always denied. Pure: no React, so a
// library runs on Node, where every status is `undetermined` and every request `denied` (there is no one to ask).

type Answer = 'granted' | 'denied' | 'blocked' | 'undetermined';

/** The Permissions API's name for each permission a page can query, none for the rest. */
const QUERY: Readonly<Record<string, string>> = {
  camera: 'camera',
  microphone: 'microphone',
  location: 'geolocation',
  notifications: 'notifications',
};

const nav = (): Navigator | undefined => (globalThis as { navigator?: Navigator }).navigator;

/** What the browser says without asking. A `denied` here is a block: a page cannot ask again until the person allows it. */
async function query(name: string): Promise<Answer> {
  const api = QUERY[name];
  if (api === undefined) return name === 'photos' ? 'granted' : 'denied';
  try {
    const state = (await nav()?.permissions?.query({ name: api as PermissionName }))?.state;
    if (state === 'granted') return 'granted';
    if (state === 'denied') return 'blocked';
    if (state === 'prompt') return 'undetermined';
  } catch {
    // Some browsers do not know a name (Safari: camera, microphone); the capability's own answer follows.
  }
  if (name === 'notifications') {
    const permission = (globalThis as { Notification?: { permission: string } }).Notification
      ?.permission;
    if (permission === 'granted') return 'granted';
    if (permission === 'denied') return 'blocked';
  }
  return 'undetermined';
}

export async function permissionStatus(name: string): Promise<string> {
  return query(name);
}

/** Asks with the capability's own prompt when the person can still be asked, and answers with what they chose. */
export async function permissionRequest(name: string): Promise<string> {
  const before = await query(name);
  if (before === 'granted' || before === 'blocked' || QUERY[name] === undefined) return before;
  const global = globalThis as {
    Notification?: { requestPermission(): Promise<string> };
  };
  try {
    if (name === 'camera' || name === 'microphone') {
      const devices = nav()?.mediaDevices;
      if (!devices) return 'denied';
      const stream = await devices.getUserMedia(
        name === 'camera' ? { video: true } : { audio: true },
      );
      for (const track of stream.getTracks()) track.stop();
      return 'granted';
    }
    if (name === 'location') {
      const geolocation = nav()?.geolocation;
      if (!geolocation) return 'denied';
      return await new Promise<Answer>((resolve) =>
        geolocation.getCurrentPosition(
          () => resolve('granted'),
          (error) => resolve(error.code === error.PERMISSION_DENIED ? 'denied' : 'granted'),
          { maximumAge: Infinity, timeout: 10_000 },
        ),
      );
    }
    if (name === 'notifications') {
      if (!global.Notification) return 'denied';
      const answer = await global.Notification.requestPermission();
      return answer === 'granted' ? 'granted' : answer === 'denied' ? 'denied' : 'undetermined';
    }
  } catch (error) {
    // `NotAllowedError` is the person (or the page's policy) refusing; any other is no device to ask about.
    return (error as { name?: string }).name === 'NotAllowedError' ? 'denied' : 'undetermined';
  }
  return 'denied';
}

/**
 * Opens the app's page in the system's settings: Android's. A web page has no way to open a browser's site settings, so this does
 * nothing there (and on Node): an app shows the person how to allow the site in the address bar.
 */
export async function permissionOpenSettings(): Promise<void> {}
