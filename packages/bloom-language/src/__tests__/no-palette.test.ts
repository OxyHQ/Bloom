// `NO_PALETTE` (a tree that reads no theme): reading it throws, naming the renderer bug, while a
// printer that walks it (Jest's diff of a failed assertion over a tree's props) shows it instead.
import { NO_PALETTE } from '../paint';

it('throws when read, and prints when walked', () => {
  expect(() => NO_PALETTE.paint).toThrow('readsOf');
  expect(() => NO_PALETTE.theme).toThrow('readsOf');
  expect(Object.keys(NO_PALETTE)).toEqual([]);
  let message = '';
  try {
    // What Mention's suite failed on: a length assertion that prints what it received.
    expect([{ palette: NO_PALETTE }]).toHaveLength(0);
  } catch (error) {
    message = (error as Error).message;
  }
  expect(message).toContain('palette');
  expect(message).not.toContain('readsOf');
  expect(JSON.stringify({ palette: NO_PALETTE })).toBe(
    '{"palette":"[Bloom language: no palette]"}',
  );
});
