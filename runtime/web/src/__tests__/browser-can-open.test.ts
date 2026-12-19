/** @jest-environment node */
// `Browser.canOpen` on the DOM (`stdlib/Bloom/browser-window.ts`): a page sees no app, so a web address and `mailto:` are true, a
// phone's schemes (`tel:`, `sms:`) are true on a phone alone (the browser's `userAgentData.mobile`, else a phone's user agent), and
// any other scheme is false. Gemies' paired-phone connection offers calls and texts only where one can be made.

import { browserCanOpen } from '../../../../stdlib/Bloom/browser-window';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148';
const ANDROID_PHONE =
  'Mozilla/5.0 (Linux; Android 15; Pixel 10 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36';
const ANDROID_TABLET =
  'Mozilla/5.0 (Linux; Android 15; Pixel Tablet) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36';
const MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';

const as = (navigator: unknown) =>
  Object.defineProperty(globalThis, 'navigator', { value: navigator, configurable: true });
const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
afterEach(() => {
  if (original) Object.defineProperty(globalThis, 'navigator', original);
});

test('a web address and mail open anywhere; an unknown scheme or no scheme does not', () => {
  as({ userAgent: MAC });
  expect(browserCanOpen('https://gemies.ai')).toBe(true);
  expect(browserCanOpen('HTTP://example.com')).toBe(true);
  expect(browserCanOpen('mailto:hi@example.com')).toBe(true);
  expect(browserCanOpen('allo://chat/1')).toBe(false);
  expect(browserCanOpen('no scheme')).toBe(false);
});

test("a phone's schemes are a phone's alone, by its user agent", () => {
  for (const [agent, phone] of [
    [IPHONE, true],
    [ANDROID_PHONE, true],
    [ANDROID_TABLET, false],
    [MAC, false],
  ] as const) {
    as({ userAgent: agent });
    expect(browserCanOpen('tel:+34600000000')).toBe(phone);
    expect(browserCanOpen('sms:+34600000000')).toBe(phone);
  }
});

test("the browser's own word comes before its user agent", () => {
  as({ userAgent: ANDROID_PHONE, userAgentData: { mobile: false } });
  expect(browserCanOpen('tel:+34600000000')).toBe(false);
  as({ userAgent: MAC, userAgentData: { mobile: true } });
  expect(browserCanOpen('sms:+34600000000')).toBe(true);
});

test('with no browser (`bloom test`) only the web and mail open', () => {
  as(undefined);
  expect(browserCanOpen('https://gemies.ai')).toBe(true);
  expect(browserCanOpen('tel:+34600000000')).toBe(false);
});
