// TanStack's `useInfiniteQuery` in a view: Bloom's `@PagedQuery(key:, initialPage:, nextPage:)`
// (#1195). `data?.pages` is the query's `pages`, `hasNextPage` is `hasMore`,
// `isFetchingNextPage` is `isLoadingMore`, and `fetchNextPage()`, whose promise never rejects,
// is `task { try? await q.loadMore() }`.
import { useInfiniteQuery } from '@tanstack/react-query';
import { Button, Text, VStack, view } from '@oxy.so/bloom-language';

interface Page {
  items: string[];
  nextCursor?: string;
}

async function list(id: string, cursor: string | undefined, signal?: AbortSignal): Promise<Page> {
  return { items: [id, cursor ?? '', signal ? 'signal' : ''] };
}

export const Items = view(function Items({ id }: { id: string }) {
  const itemsQuery = useInfiniteQuery<Page>({
    queryKey: ['items', id],
    queryFn: ({ pageParam }) => list(id, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    enabled: id.length > 0,
    staleTime: 30_000,
  });
  const items = itemsQuery.data?.pages.flatMap((page) => page.items) ?? [];
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = itemsQuery;
  const {
    data,
    isPending,
    fetchNextPage: more,
  } = useInfiniteQuery<Page>({
    queryKey: ['other', id],
    queryFn: async ({ pageParam, signal }) => {
      const page = await list(id, pageParam, signal);
      return page;
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage, pages) => (pages.length < 3 ? lastPage.nextCursor : undefined),
  });
  const others = data?.pages.flatMap((page) => page.items) ?? [];
  return VStack(
    Text(itemsQuery.isPending ? 'loading' : items.join(', ')),
    Text(isPending ? 'waiting' : others.join(', ')),
    Text(isFetchingNextPage ? 'more' : ''),
    Button(Text('More'))
      .disabled(!hasNextPage)
      .onPress(() => {
        void fetchNextPage();
      }),
    Button(Text('Others')).onPress(() => {
      void more();
    }),
  );
});
