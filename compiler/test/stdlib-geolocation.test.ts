/**
 * @jest-environment jsdom
 *
 * `Geolocation` on the web (`stdlib/Bloom/device-location.ts`): `navigator.geolocation.getCurrentPosition`, replaced here by what it
 * answers (jsdom has none): a fix, each of its three errors, and a browser without it.
 */
import { locationCurrent } from '../../stdlib/Bloom/device-location';

type Options = { enableHighAccuracy?: boolean; timeout?: number; maximumAge?: number };

function withGeolocation(
  answer: (
    ok: (position: unknown) => void,
    fail: (error: { code: number }) => void,
    options: Options,
  ) => void,
): jest.Mock {
  const getCurrentPosition = jest.fn(answer);
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { geolocation: { getCurrentPosition } },
  });
  return getCurrentPosition;
}

describe('Geolocation on the web', () => {
  afterEach(() => {
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} });
  });

  it('gives the fix as ok, latitude, longitude and accuracy, asking with the caller’s accuracy and timeout', async () => {
    const asked = withGeolocation((ok) =>
      ok({ coords: { latitude: 41.3874, longitude: 2.1686, accuracy: 25 } }),
    );
    await expect(locationCurrent(true, 10_000)).resolves.toEqual(['ok', '41.3874', '2.1686', '25']);
    expect(asked.mock.calls[0]?.[2]).toEqual({
      enableHighAccuracy: true,
      timeout: 10_000,
      maximumAge: 60_000,
    });
  });

  it('names each error the browser gives', async () => {
    for (const [code, reason] of [
      [1, 'denied'],
      [2, 'unavailable'],
      [3, 'timeout'],
    ] as const) {
      withGeolocation((_ok, fail) => fail({ code }));
      await expect(locationCurrent(false, 0)).resolves.toEqual([reason]);
    }
  });

  it('is unavailable where the browser has no geolocation (or on Node)', async () => {
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} });
    await expect(locationCurrent(false, 5_000)).resolves.toEqual(['unavailable']);
  });
});
