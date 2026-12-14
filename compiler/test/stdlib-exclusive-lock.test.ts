/**
 * @jest-environment node
 *
 * `withExclusiveLock` (`exclusiveLock`, stdlib/Bloom/runtime.ts): one holder of a name at a time, in call order, released by a
 * holder that throws, names apart; over the browser's Web Locks when the page has them (every tab of the origin), else a queue
 * of the page's own.
 */
import { exclusiveLock } from '../../stdlib/Bloom/runtime';

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 1));

/** A holder that logs its start and end around a wait. */
function holder(log: string[], name: string, tag: string, fail = false) {
  return exclusiveLock(name, async () => {
    log.push(`${tag} start`);
    await tick();
    log.push(`${tag} end`);
    if (fail) throw new Error(`${tag} failed`);
    return tag;
  });
}

describe('exclusiveLock without Web Locks (the page alone)', () => {
  it('runs one holder of a name at a time, in call order, never interleaved at await', async () => {
    const log: string[] = [];
    const all = await Promise.all([
      holder(log, 'a', '1'),
      holder(log, 'a', '2'),
      holder(log, 'a', '3'),
    ]);
    expect(all).toEqual(['1', '2', '3']);
    expect(log).toEqual(['1 start', '1 end', '2 start', '2 end', '3 start', '3 end']);
  });

  it('releases the lock when its holder throws, and the error reaches only that caller', async () => {
    const log: string[] = [];
    const failed = holder(log, 'b', 'x', true);
    const next = holder(log, 'b', 'y');
    await expect(failed).rejects.toThrow('x failed');
    expect(await next).toBe('y');
    expect(log).toEqual(['x start', 'x end', 'y start', 'y end']);
  });

  it('keeps names apart', async () => {
    const log: string[] = [];
    await Promise.all([holder(log, 'c', 'c1'), holder(log, 'd', 'd1')]);
    expect(log.slice(0, 2).sort()).toEqual(['c1 start', 'd1 start']);
  });
});

describe('exclusiveLock over Web Locks (every tab of the origin)', () => {
  it("asks the browser for the name, exclusive, and answers the holder's result", async () => {
    const asked: [string, unknown][] = [];
    const locks = {
      request: async <T>(name: string, options: unknown, work: () => Promise<T>) => {
        asked.push([name, options]);
        return work();
      },
    };
    const before = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    Object.defineProperty(globalThis, 'navigator', {
      value: { locks },
      configurable: true,
      writable: true,
    });
    try {
      expect(await exclusiveLock('allo.device.a', () => 42)).toBe(42);
    } finally {
      if (before) Object.defineProperty(globalThis, 'navigator', before);
      else delete (globalThis as Record<string, unknown>).navigator;
    }
    expect(asked).toEqual([['allo.device.a', { mode: 'exclusive' }]]);
  });
});
