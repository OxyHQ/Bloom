// A next-page function that reads the page params (jobs/[id]/applications'
// getNextJobApplicationPage): Bloom's `nextPage` takes TanStack's four (#1246), so the function is
// `nextPage` itself; an arrow taking the four is a closure of four.
import { useInfiniteQuery } from '@tanstack/react-query';
import { Text, VStack, view } from '@oxy.so/bloom-language';
import { nextUnvisited, type CursorPage } from './paging';

async function list(cursor: string | undefined): Promise<CursorPage> {
  return { items: [cursor ?? ''], hasMore: false };
}

export const Pages = view(function Pages() {
  const pagesQuery = useInfiniteQuery({
    queryKey: ['pages'],
    queryFn: ({ pageParam }) => list(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: nextUnvisited,
  });
  const guarded = useInfiniteQuery({
    queryKey: ['guarded'],
    queryFn: ({ pageParam }) => list(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last, _pages, _lastParam, params) =>
      params.includes(last.nextCursor) ? undefined : last.nextCursor,
  });
  const items = pagesQuery.data?.pages.flatMap((page) => page.items) ?? [];
  const more = guarded.data?.pages.length ?? 0;
  return VStack(Text(items.join(', ')), Text(String(more)));
});
