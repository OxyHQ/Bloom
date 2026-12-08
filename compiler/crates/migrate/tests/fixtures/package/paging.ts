export interface CursorPage {
  items: string[];
  hasMore: boolean;
  nextCursor?: string;
}

/** TanStack's whole getNextPageParam: a cursor no earlier page was fetched with. */
export function nextUnvisited(
  page: CursorPage,
  _pages: unknown[],
  _lastPageParam: string | undefined,
  pageParams: (string | undefined)[],
): string | undefined {
  return page.hasMore && !pageParams.includes(page.nextCursor) ? page.nextCursor : undefined;
}
