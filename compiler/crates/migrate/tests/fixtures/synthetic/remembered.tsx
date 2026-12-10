// A `ReadonlyMap<K, V>` is a `Map<K, V>`, and `new Map(m).set(k, v)` (a copy, then a set) is
// `m.setting(k, v)`. A view helper that returns nothing on some paths (`return undefined`) is a
// `View?`; an `if` with no `else` that ends one of its branches draws in a `Group`.
import { useState } from 'react';
import { Text, VStack, view, toElement } from '@oxy.so/bloom-language';

export const Remembered = view(function Remembered({ keys, busy }: { keys: string[]; busy: boolean }) {
  const [names, setNames] = useState<ReadonlyMap<string, string>>(() => new Map());
  const remember = (key: string, name: string) => setNames((previous) => new Map(previous).set(key, name));
  const footer = () => {
    if (busy) return toElement(Text('Loading'));
    if (keys.length === 0) return undefined;
    const note = names.size > 0 ? 'Remembered' : undefined;
    if (!note) return undefined;
    return toElement(Text(note).onPress(() => remember('a', 'b')));
  };
  return VStack(Text(names.get(keys[0] ?? '') ?? 'Nobody'), footer());
});
