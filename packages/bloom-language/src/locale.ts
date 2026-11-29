import { useMemo } from 'react';
import { useBloomLocale } from '@oxy.so/bloom/locale';

/** A language and region, as BCP 47 writes it (`en`, `es-ES`): the standard library's `Locale`. */
export interface BloomLocale {
  readonly identifier: string;
}

/** The device's locale, where no `BloomProvider`/`LocaleProvider` sets one. */
function deviceLocale(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale || 'en';
  } catch {
    return 'en';
  }
}

/**
 * `@Environment(\.locale)`: the locale the view is drawn in, the nearest `BloomProvider`'s or
 * `LocaleProvider`'s `locale`, else the device's. A view reading it draws again when it changes.
 */
export function useLocale(): BloomLocale {
  const identifier = useBloomLocale() ?? deviceLocale();
  return useMemo(() => Object.freeze({ identifier }), [identifier]);
}
