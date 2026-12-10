// TanStack's `useMutation` in a view: Bloom's `Mutation` (#1195), `mutate(x)` as `start(x)` and
// `await mutateAsync(x)` as `try await m(x)`; `queryClient.invalidateQueries({ queryKey })` as
// `QueryCache.shared.invalidate(k)`, and a destructured `refetch()` as the `@Query`'s.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Text, VStack, view } from '@oxy.so/bloom-language';

async function names(): Promise<string[]> {
  return ['a'];
}
async function remove(id: string): Promise<string[]> {
  return [id];
}

export const Names = view(function Names() {
  const queryClient = useQueryClient();
  const { data: list = [], refetch } = useQuery({ queryKey: ['names'], queryFn: () => names() });
  const removal = useMutation({
    mutationFn: (id: string) => remove(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['names'] });
    },
  });
  return VStack(
    Text(list.join(', ')),
    Button(Text('Remove')).disabled(removal.isPending).onPress(() => removal.mutate('a')),
    Button(Text('Remove now')).onPress(async () => {
      await removal.mutateAsync('b');
      await refetch();
    }),
  );
});
