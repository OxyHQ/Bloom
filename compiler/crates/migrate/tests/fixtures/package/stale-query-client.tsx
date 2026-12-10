// Mention's G12: a view whose `useQuery` becomes Bloom's `@Query` and that keeps a `queryClient` call the
// translation has no form for. That call acts on TanStack's cache, where nothing reads any more, so the list
// would not refresh: it carries a `// bloom: review` note (the file is "needs review", never a clean
// migration). `invalidateQueries({ queryKey })`, which has a form, stays `QueryCache.shared.invalidate`.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Text, VStack, view } from '@oxy.so/bloom-language';

async function words(): Promise<string[]> {
  return ['a'];
}

export const Words = view(function Words() {
  const queryClient = useQueryClient();
  const { data: list = [] } = useQuery({ queryKey: ['words'], queryFn: () => words() });
  return VStack(
    Text(list.join(', ')),
    Button(Text('Refresh')).onPress(() => {
      queryClient.invalidateQueries({ predicate: (query) => query.queryKey[0] === 'words' });
    }),
  );
});
