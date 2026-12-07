// A JSON record's member narrowed by `typeof … === 'string'` (`l.title`): inside a package TS's `unknown` is
// the stdlib's `JSONValue`, so the narrowed member is a `String` and its `isEmpty` is Bloom's, never a field
// TS does not have (bloomc refuses `.isEmpty` of a `Foreign`, B0601, while the draft still says `Foreign`).
import { Text, view } from '@oxy.so/bloom-language';

export function titles(items: Record<string, unknown>[]): string[] {
  return items.map((l: Record<string, unknown>) =>
    typeof l.title === 'string' && l.title ? l.title : 'Untitled',
  );
}

export const Titles = view(function Titles(props: { items: Record<string, unknown>[] }) {
  return Text(titles(props.items).join(', '));
});
