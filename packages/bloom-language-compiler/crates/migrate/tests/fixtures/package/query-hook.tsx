// A private hook that only returns a query, read once as a binding (TopicWidgets' `useTopic`):
// the binding is the view's own `@Query`, the hook's parameter renamed to the call's argument.
import { useQuery } from '@tanstack/react-query';
import { Text, VStack, view } from '@oxy.so/bloom-language';

async function topic(term: string): Promise<string[]> {
  return [term];
}

/** The topic, read by the view. */
function useTopic(term: string) {
  return useQuery({
    queryKey: ['topic', term],
    queryFn: () => topic(term),
    enabled: term.length > 0,
    staleTime: 60_000,
  });
}

export const Topic = view(function Topic({ name }: { name: string }) {
  const { data } = useTopic(name);
  return VStack(Text(data ? data.join(', ') : 'loading'));
});
