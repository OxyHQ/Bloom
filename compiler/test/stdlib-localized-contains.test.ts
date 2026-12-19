/**
 * @jest-environment node
 *
 * `String.localizedStandardContains` (stdlib/Bloom/Core.bloom) folds both sides with the web's `foldedForSearch`: accents off, lower case,
 * so a search box finds what was typed whatever its case and accents.
 */
import { foldedForSearch } from '../../stdlib/Bloom/runtime';

const contains = (text: string, other: string) => {
  const needle = foldedForSearch(other);
  return needle !== '' && foldedForSearch(text).includes(needle);
};

it('ignores case and accents on both sides', () => {
  expect(foldedForSearch('Reunión ÉCOLE Ñandú Çà')).toBe('reunion ecole nandu ca');
  expect(contains('Reunión de equipo', 'reunion')).toBe(true);
  expect(contains('école', 'ECOLE')).toBe(true);
  expect(contains('cafe', 'café')).toBe(true);
  expect(contains('Gemies', 'gemis')).toBe(false);
});

it('finds nothing for nothing typed', () => {
  expect(contains('anything', '')).toBe(false);
});

it('the fold is public: a host matches its own text as the search does', () => {
  // `text.foldedForSearch()` is this function (stdlib/Bloom/Core.bloom), on every platform.
  expect(foldedForSearch('Thread de Équipe')).toBe('thread de equipe');
  expect(foldedForSearch('thread de equipe').includes(foldedForSearch('ÉQUIPE'))).toBe(true);
});
