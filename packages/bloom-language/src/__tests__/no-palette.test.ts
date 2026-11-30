// `NO_PALETTE` (a tree that reads no theme): reading it throws, naming the renderer bug, while a
// printer that walks it (Jest's diff of a failed assertion over a tree's props) shows it instead.
import { format } from 'pretty-format';
import { NO_PALETTE } from '../paint';

it('throws when read, and prints when walked', () => {
  expect(() => NO_PALETTE.paint).toThrow('readsOf');
  expect(() => NO_PALETTE.theme).toThrow('readsOf');
  expect(Object.keys(NO_PALETTE)).toEqual([]);
  expect(() => format({ palette: NO_PALETTE })).not.toThrow();
  expect(JSON.stringify({ palette: NO_PALETTE })).toBe(
    '{"palette":"[Bloom language: no palette]"}',
  );
});
