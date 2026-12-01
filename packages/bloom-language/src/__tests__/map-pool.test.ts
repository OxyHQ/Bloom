// The bounded pool `scripts/verify-bundle.mjs` runs its family bundles in.
const { mapPool } = require('../../scripts/map-pool.cjs') as {
  mapPool: <T, R>(
    items: T[],
    limit: number,
    work: (item: T, index: number) => Promise<R>,
  ) => Promise<R[]>;
};

const tick = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('mapPool', () => {
  it('returns the results in the order of the items, however the work finishes', async () => {
    const delays = [30, 1, 20, 2, 10];
    const out = await mapPool(delays, 3, async (delay, index) => {
      await tick(delay);
      return `${index}:${delay}`;
    });
    expect(out).toEqual(['0:30', '1:1', '2:20', '3:2', '4:10']);
  });

  it('never runs more than `limit` at once, and does use all of them', async () => {
    let running = 0;
    let peak = 0;
    await mapPool(
      Array.from({ length: 12 }, (_, i) => i),
      4,
      async () => {
        peak = Math.max(peak, ++running);
        await tick(5);
        running--;
      },
    );
    expect(peak).toBe(4);
  });

  it('handles no items, a limit above the count and a limit below one', async () => {
    expect(await mapPool([], 4, async () => 1)).toEqual([]);
    expect(await mapPool([1, 2], 99, async (n) => n * 2)).toEqual([2, 4]);
    expect(await mapPool([1, 2, 3], 0, async (n) => n)).toEqual([1, 2, 3]);
  });

  it('rejects with the first failure and starts nothing after it', async () => {
    const started: number[] = [];
    await expect(
      mapPool([0, 1, 2, 3, 4, 5], 1, async (n) => {
        started.push(n);
        if (n === 2) throw new Error('over budget');
      }),
    ).rejects.toThrow('over budget');
    expect(started).toEqual([0, 1, 2]);
  });
});
