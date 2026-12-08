// An effect that lists a `useCallback` re-runs when the callback's own deps change: bloomc's
// function is a new value each render (it reads `items`, which its loads write), so `.task(id:)`
// is the callback's deps (`id`), not the function.
import { useCallback, useEffect, useState } from 'react';
import { Text, VStack, view } from '@oxy.so/bloom-language';

async function fetchPage(id: string): Promise<string[]> {
  return [id];
}

export const Loader = view(function Loader({ id }: { id: string }) {
  const [items, setItems] = useState<string[]>([]);
  const load = useCallback(async () => {
    const page = await fetchPage(id);
    setItems((previous) => [...previous, ...page]);
  }, [id]);
  useEffect(() => {
    void load();
  }, [load]);
  return VStack(Text(String(items.length)));
});
