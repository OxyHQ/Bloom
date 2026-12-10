/** @jest-environment jsdom */
// The device's locale and time zone (`currentLocale`, `currentTimeZone`) are read once, not with each date a row formats, and again
// once the browser says its languages changed or the page comes back to the front.

jest.mock('../../../../stdlib/Bloom/text', () => jest.requireActual('../../text/text'), {
  virtual: true,
});

// eslint-disable-next-line @typescript-eslint/no-require-imports
const std =
  require('../../../../stdlib/Bloom/runtime') as typeof import('../../../../stdlib/Bloom/runtime');

test('reads the device locale once, and again after a language change', () => {
  const made = jest.spyOn(Intl, 'DateTimeFormat');
  made.mockClear();
  const first = std.currentLocale();
  for (let i = 0; i < 50; i++) std.currentLocale();
  std.currentTimeZone();
  expect(made).toHaveBeenCalledTimes(1);
  window.dispatchEvent(new Event('languagechange'));
  expect(std.currentLocale()).toBe(first);
  expect(made).toHaveBeenCalledTimes(2);
  document.dispatchEvent(new Event('visibilitychange'));
  std.currentTimeZone();
  expect(made).toHaveBeenCalledTimes(3);
  made.mockRestore();
});
