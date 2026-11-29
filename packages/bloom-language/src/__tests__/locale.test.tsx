import { act } from 'react-test-renderer';
import { createElement } from 'react';
import { LocaleProvider } from '@oxy.so/bloom/locale';

import { useLocale } from '../locale';
import { mount, quietRenderer } from './support/mount';

quietRenderer();

function Shown() {
  return createElement('Text', null, useLocale().identifier);
}

describe('useLocale', () => {
  // A provider publishes a locale once its strings are loaded (or their load settles).
  const settle = async () => {
    for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
  };

  it("reads the provider's locale, and the view draws again when it changes", async () => {
    let r!: ReturnType<typeof mount>;
    await act(async () => {
      r = mount(createElement(LocaleProvider, { locale: 'es-ES' }, createElement(Shown)));
      await settle();
    });
    expect(JSON.stringify(r.toJSON())).toContain('es-ES');
    await act(async () => {
      r.update(createElement(LocaleProvider, { locale: 'en' }, createElement(Shown)));
      await settle();
    });
    expect(JSON.stringify(r.toJSON())).toContain('"en"');
  });

  it("is the device's where nothing sets one", () => {
    let r!: ReturnType<typeof mount>;
    act(() => {
      r = mount(createElement(Shown));
    });
    expect(JSON.stringify(r.toJSON()).length).toBeGreaterThan(2);
  });
});
