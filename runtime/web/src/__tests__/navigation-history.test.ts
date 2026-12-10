// The history a navigator keeps: a tape of entries and the place on it, as plain data.
import {
  freshKey,
  moved,
  normalizeHistory,
  pushed,
  replaced,
  serializeHistory,
} from '../navigation-history';

const root = { key: 'p-0', path: '/' };
const three = {
  entries: [root, { key: 'p-1', path: '/c/1' }, { key: 'p-2', path: '/c/2' }],
  index: 2,
};

describe('a navigation history', () => {
  it('goes back, forward and by many, and stops at its ends', () => {
    expect(moved(three, -1).index).toBe(1);
    expect(moved(three, -2).index).toBe(0);
    expect(moved(three, -9).index).toBe(0);
    expect(moved(moved(three, -2), 1).index).toBe(1);
    expect(moved(three, 1)).toBe(three);
    expect(moved(three, Number.NaN)).toBe(three);
    expect(moved(three, -1.9).index).toBe(1);
  });

  it('throws away what is ahead on a push, and keeps it on a move', () => {
    const back = moved(three, -2);
    expect(back.entries).toHaveLength(3);
    const next = pushed(back, { key: 'p-3', path: '/page/4' });
    expect(next.entries.map((e) => e.path)).toEqual(['/', '/page/4']);
    expect(next.index).toBe(1);
  });

  it('replaces the entry in front alone', () => {
    const next = replaced(moved(three, -1), { key: 'p-9', path: '/c/9' });
    expect(next.entries.map((e) => e.path)).toEqual(['/', '/c/9', '/c/2']);
    expect(next.index).toBe(1);
  });

  it('is made valid: empty is the fallback, the index is clamped, keys must be unique and nonempty', () => {
    expect(normalizeHistory({ entries: [], index: 4 }, root)).toEqual({
      entries: [root],
      index: 0,
    });
    expect(normalizeHistory({ ...three, index: 7 }, root).index).toBe(2);
    expect(normalizeHistory({ ...three, index: -3 }, root).index).toBe(0);
    expect(normalizeHistory({ ...three, index: Number.NaN }, root).index).toBe(0);
    expect(() =>
      normalizeHistory({ entries: [root, { key: 'p-0', path: '/c/1' }], index: 0 }, root),
    ).toThrow(/unique/);
    expect(() => normalizeHistory({ entries: [{ key: '', path: '/' }], index: 0 }, root)).toThrow(
      /nonempty/,
    );
  });

  it('is saved as keys and paths alone, never the live route an entry was opened with', () => {
    const live = { entries: [{ ...root, route: { kind: 'home' } }], index: 0 };
    expect(serializeHistory(live)).toEqual({ entries: [root], index: 0 });
    expect(JSON.parse(JSON.stringify(serializeHistory(live)))).toEqual({
      entries: [root],
      index: 0,
    });
  });

  it('makes keys no entry has', () => {
    const [key, n] = freshKey('p', three.entries, 0);
    expect(key).toBe('p-3');
    expect(n).toBe(3);
    expect(freshKey('p', [{ key: 'p-1', path: '/' }], 0)[0]).toBe('p-2');
  });
});
