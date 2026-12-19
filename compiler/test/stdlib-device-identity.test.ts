/**
 * @jest-environment node
 *
 * `Device.current` on the web (`stdlib/Bloom/device-identity.ts`): the browser's family and major version and the operating system,
 * from Client Hints where the browser has them, else from its user agent string; the most specific browser first (Edge, Opera and
 * Samsung Internet also say Chrome and Safari), an iPad asking for desktop pages is iPadOS, and macOS and Windows have no version.
 */
import { deviceName, readDevice } from '../../stdlib/Bloom/device-identity';

const MAC_SAFARI =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15';
const MAC_CHROME =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const WIN_EDGE =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0';
const LINUX_FIREFOX = 'Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0';
const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';
const IPHONE_CHROME =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1';
const ANDROID_SAMSUNG =
  'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36';
const ANDROID_REDUCED =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const OPERA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36 OPR/115.0.0.0';
const CHROMEBOOK =
  'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

describe('Device.current on the web', () => {
  test('a user agent string: the browser most specific first, its major version, the operating system', () => {
    expect(readDevice(MAC_SAFARI)).toEqual({
      os: 'macos',
      browser: 'safari',
      browserVersion: '18',
    });
    expect(readDevice(MAC_CHROME)).toEqual({
      os: 'macos',
      browser: 'chrome',
      browserVersion: '131',
    });
    expect(readDevice(WIN_EDGE)).toEqual({ os: 'windows', browser: 'edge', browserVersion: '131' });
    expect(readDevice(LINUX_FIREFOX)).toEqual({
      os: 'linux',
      browser: 'firefox',
      browserVersion: '133',
    });
    expect(readDevice(OPERA)).toEqual({ os: 'windows', browser: 'opera', browserVersion: '115' });
    expect(readDevice(CHROMEBOOK)).toEqual({
      os: 'chromeos',
      browser: 'chrome',
      browserVersion: '131',
    });
    expect(readDevice(IPHONE_SAFARI)).toEqual({
      os: 'ios',
      osVersion: '18.2',
      browser: 'safari',
      browserVersion: '18',
    });
    // Chrome on iOS is WebKit, but the person's browser is Chrome.
    expect(readDevice(IPHONE_CHROME)).toEqual({
      os: 'ios',
      osVersion: '17.4',
      browser: 'chrome',
      browserVersion: '131',
    });
    expect(readDevice(ANDROID_SAMSUNG)).toEqual({
      os: 'android',
      osVersion: '14',
      browser: 'samsungInternet',
      browserVersion: '26',
    });
  });

  test("a reduced agent's Android version is no version", () => {
    expect(readDevice(ANDROID_REDUCED)).toEqual({
      os: 'android',
      browser: 'chrome',
      browserVersion: '131',
    });
  });

  test('an iPad asking for desktop pages says Macintosh and takes touches: iPadOS', () => {
    expect(readDevice(MAC_SAFARI, undefined, 5).os).toBe('ipados');
    expect(readDevice(MAC_SAFARI, undefined, 0).os).toBe('macos');
  });

  test('Client Hints name the brand and the platform when the browser has them', () => {
    const hints = (platform: string, ...brands: [string, string][]) => ({
      platform,
      brands: brands.map(([brand, version]) => ({ brand, version })),
    });
    expect(
      readDevice(
        MAC_CHROME,
        hints('macOS', ['Not_A Brand', '8'], ['Chromium', '131'], ['Google Chrome', '131']),
      ),
    ).toEqual({ os: 'macos', browser: 'chrome', browserVersion: '131' });
    expect(
      readDevice(
        WIN_EDGE,
        hints('Windows', ['Microsoft Edge', '131'], ['Chromium', '131'], ['Not?A_Brand', '99']),
      ),
    ).toEqual({ os: 'windows', browser: 'edge', browserVersion: '131' });
    // Chromium alone is Chrome's family; a fork's own brand beside it (Brave) is another browser.
    expect(readDevice(LINUX_FIREFOX, hints('Linux', ['Chromium', '130'])).browser).toBe('chrome');
    expect(readDevice(MAC_CHROME, hints('macOS', ['Brave', '131'], ['Chromium', '131']))).toEqual({
      os: 'macos',
      browser: 'other',
    });
    expect(readDevice(CHROMEBOOK, hints('Chrome OS', ['Google Chrome', '131'])).os).toBe(
      'chromeos',
    );
  });

  test('an agent Bloom does not know (a test runtime) is other, never a guess', () => {
    expect(readDevice('Bun/1.4.5')).toEqual({ os: 'other', browser: 'other' });
    expect(readDevice('')).toEqual({ os: 'other', browser: 'other' });
  });
});

it('has no name the person gave the device on the web: a browser never says it', () => {
  expect(deviceName()).toBeUndefined();
});
