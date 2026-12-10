// TanStack's `useQuery` in a view: Bloom's `@Query(key:, …)` (#1195), its result read from the
// `QueryState` (`data` is `value`, `isPending` is `isLoading`, v5's `isLoading` is
// `isLoading && isFetching`), and `await q.refetch()`, which never rejects, as `try? await`.
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Button, Text, VStack, view } from '@oxy.so/bloom-language';

async function names(id: string): Promise<string[]> {
  return [id];
}

export const Names = view(function Names({ id }: { id: string }) {
  const { data: list = [], isLoading } = useQuery({
    queryKey: ['names', id],
    queryFn: () => names(id),
    enabled: id.length > 0,
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });
  const other = useQuery({
    queryKey: ['other', id],
    queryFn: () => names(id),
    placeholderData: keepPreviousData,
  });
  return VStack(
    Text(isLoading ? 'loading' : list.join(', ')),
    Text(other.isPending ? 'waiting' : String(other.data?.length ?? 0)),
    Button(Text('Again')).onPress(async () => {
      await other.refetch();
    }),
  );
});
