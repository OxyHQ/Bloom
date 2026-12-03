// A query spreading a policy another module exports: its options inlined in `@Query`'s order
// (`meta: { persist: false }` is `persists: false`, kept out of the app's persisted storage).
import { useQuery } from '@tanstack/react-query';
import { Text, view } from '@oxy.so/bloom-language';
import { queryPolicy } from './query-policy';

async function members(id: string): Promise<string[]> {
  return [id];
}

export const Members = view(function Members({ id }: { id: string }) {
  const query = useQuery({
    ...queryPolicy,
    queryKey: ['members', id],
    queryFn: () => members(id),
    enabled: id.length > 0,
  });
  return Text(query.data ? query.data.join(', ') : 'loading');
});
