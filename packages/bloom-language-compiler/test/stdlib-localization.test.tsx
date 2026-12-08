/**
 * @jest-environment node
 *
 * The standard library's localization (`stdlib/Bloom/runtime.ts`): a count of 0 takes a
 * catalog's `zero` form in every language, as i18next's `_zero` does, and a view that read
 * the locale with `useLocalization()` re-draws when `Locale.prefer` changes it.
 */
import { act, createElement } from 'react';
import TestRenderer from 'react-test-renderer';

import { useLocaleIdentifier } from '../stdlib/Bloom/locale-hook';
import { localize, regionName, registerCatalog, setPreferredLocale } from '../stdlib/Bloom/runtime';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Label() {
  const locale = useLocaleIdentifier();
  return localize('loading', {}, undefined, locale);
}

registerCatalog('en', {
  loading: 'Loading',
  related: { zero: 'Related, not merged', one: '{count} more', other: '{count} more' },
});
registerCatalog('es', { loading: 'Cargando' });
registerCatalog('ar', { related: { zero: 'صفر', one: 'واحد', other: '{count}' } });

test('a count of 0 takes the zero form in every language, then CLDR', () => {
  setPreferredLocale('en');
  expect(localize('related', {}, 0)).toBe('Related, not merged');
  expect(localize('related', {}, 1)).toBe('1 more');
  expect(localize('related', {}, 2)).toBe('2 more');
  expect(localize('related', {}, 0, 'ar')).toBe('صفر');
});

test('a mounted label re-draws in the locale preferred after it', () => {
  setPreferredLocale('en');
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(createElement(Label));
  });
  expect(renderer.toJSON()).toBe('Loading');
  act(() => setPreferredLocale('es'));
  expect(renderer.toJSON()).toBe('Cargando');
  act(() => renderer.unmount());
  setPreferredLocale('en');
});

test('without Intl.PluralRules (Hermes, no polyfill), a count takes i18next’s fallback instead of throwing', () => {
  const PluralRules = Intl.PluralRules;
  // A locale no earlier test resolved, so its rule is made while PluralRules is gone.
  registerCatalog('ru', {
    posts: { one: '{count} пост', few: '{count} поста', other: '{count} постов' },
  });
  try {
    (Intl as { PluralRules?: unknown }).PluralRules = undefined;
    expect(localize('posts', {}, 1, 'ru')).toBe('1 пост');
    expect(localize('posts', {}, 3, 'ru')).toBe('3 постов');
  } finally {
    (Intl as { PluralRules?: unknown }).PluralRules = PluralRules;
  }
});

test('a region is named in the locale’s language (Intl.DisplayNames), and a code that names none is undefined', () => {
  expect(regionName('ES', 'en')).toBe('Spain');
  expect(regionName('DE', 'es')).toBe('Alemania');
  expect(regionName('es', 'es-MX')).toBe('España');
  expect(regionName('419', 'en')).toBe('Latin America');
  expect(regionName('XX', 'en')).toBeUndefined();
  // Not a region code at all: `Intl.DisplayNames` throws a RangeError, the caller shows the code.
  expect(regionName('Spain', 'en')).toBeUndefined();
  expect(regionName('', 'en')).toBeUndefined();
  // The device's own locale for ''.
  expect(typeof regionName('ES', '')).toBe('string');
});

test('without Intl.DisplayNames (Hermes, no polyfill), a region has no name instead of throwing', () => {
  const DisplayNames = Intl.DisplayNames;
  try {
    (Intl as { DisplayNames?: unknown }).DisplayNames = undefined;
    // A locale no earlier test resolved, so its names are made while DisplayNames is gone.
    expect(regionName('ES', 'fr')).toBeUndefined();
  } finally {
    (Intl as { DisplayNames?: unknown }).DisplayNames = DisplayNames;
  }
  expect(regionName('ES', 'fr')).toBeUndefined();
  expect(regionName('ES', 'it')).toBe('Spagna');
});
