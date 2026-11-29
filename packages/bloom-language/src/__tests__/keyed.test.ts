/**
 * Swift's `Hashable` keys and elements (`[Point: Int]`, `Set<Point>`, `[Double: Int]`): a key is
 * found by Bloom's `==`, not by identity.
 */
import { hashKey, KeyedMap, KeyedSet } from '../text';

describe('KeyedMap', () => {
  it('finds a struct key by its fields, whatever their order or an absent optional', () => {
    const map = new KeyedMap<{ x: number; y: number; label?: string }, string>();
    map.set({ x: 1, y: 2 }, 'a');
    expect(map.get({ y: 2, x: 1 })).toBe('a');
    expect(map.get({ x: 1, y: 2, label: undefined })).toBe('a');
    expect(map.get({ x: 2, y: 1 })).toBeUndefined();
    map.set({ y: 2, x: 1 }, 'b');
    expect(map.size).toBe(1);
    expect([...map]).toEqual([[{ x: 1, y: 2 }, 'b']]);
  });

  it('treats Double keys as Swift does: -0 is 0, and NaN equals nothing', () => {
    const map = new KeyedMap<number, number>();
    map.set(-0, 1);
    expect(map.get(0)).toBe(1);
    map.set(Number.NaN, 2);
    map.set(Number.NaN, 3);
    expect(map.size).toBe(3);
    expect(map.get(Number.NaN)).toBeUndefined();
  });

  it('is a Map, copied by its constructor', () => {
    const map = new KeyedMap([[{ id: 'a' }, 1]]);
    const copy = new KeyedMap(map);
    copy.set({ id: 'b' }, 2);
    expect(map).toBeInstanceOf(Map);
    expect(map.size).toBe(1);
    expect(copy.size).toBe(2);
    expect([...copy.keys()]).toEqual([{ id: 'a' }, { id: 'b' }]);
    expect(copy.delete({ id: 'a' })).toBe(true);
    expect([...copy.values()]).toEqual([2]);
  });
});

describe('KeyedSet', () => {
  it('holds each value once by ==', () => {
    const set = new KeyedSet([{ tag: 'a' }, { tag: 'a' }, { tag: 'b', _0: [1, 2] }]);
    expect(set.size).toBe(2);
    expect(set.has({ tag: 'b', _0: [1, 2] })).toBe(true);
    expect(set).toBeInstanceOf(Set);
  });
});

describe('hashKey', () => {
  it('reads a dictionary and a set in any order, a date by its instant, a class by identity', () => {
    expect(
      hashKey(
        new Map([
          ['a', 1],
          ['b', 2],
        ]),
      ),
    ).toBe(
      hashKey(
        new Map([
          ['b', 2],
          ['a', 1],
        ]),
      ),
    );
    expect(hashKey(new Set([1, 2]))).toBe(hashKey(new Set([2, 1])));
    expect(hashKey(new Date(5))).toBe(hashKey(new Date(5)));
    class Box {}
    const one = new Box();
    expect(hashKey(one)).toBe(hashKey(one));
    expect(hashKey(one)).not.toBe(hashKey(new Box()));
    expect(hashKey('1')).not.toBe(hashKey(1));
  });
});
