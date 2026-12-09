// `Geolocation` (Geolocation.bloom) on the web and in Node: the browser's `navigator.geolocation`. Not `geolocation.ts`, which a
// case-blind file system reads as `Geolocation.ts`. The answer is the module's strings: `ok`, the latitude, the longitude and the
// accuracy in metres; or `denied`, `unavailable` or `timeout` alone. Pure: no React, so a library runs on Node, where there is no
// position to give (`unavailable`).

/** How long a position read before is still good enough to give again (a minute), as Android's last fix is. */
const MAXIMUM_AGE_MS = 60_000;

export async function locationCurrent(highAccuracy: boolean, timeoutMs: number): Promise<string[]> {
  const geolocation = (globalThis as { navigator?: Navigator }).navigator?.geolocation;
  if (!geolocation) return ['unavailable'];
  return new Promise<string[]>((resolve) => {
    geolocation.getCurrentPosition(
      (position) =>
        resolve([
          'ok',
          String(position.coords.latitude),
          String(position.coords.longitude),
          String(position.coords.accuracy ?? 0),
        ]),
      (error) => {
        // `PERMISSION_DENIED` 1, `POSITION_UNAVAILABLE` 2, `TIMEOUT` 3.
        if (error.code === 1) resolve(['denied']);
        else if (error.code === 3) resolve(['timeout']);
        else resolve(['unavailable']);
      },
      {
        enableHighAccuracy: highAccuracy,
        timeout: timeoutMs > 0 ? timeoutMs : undefined,
        maximumAge: MAXIMUM_AGE_MS,
      },
    );
  });
}
