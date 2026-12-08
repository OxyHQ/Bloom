export interface CatalogSearch<T> {
  results: T[];
  isLoading: boolean;
}

export function useCatalogSearch<T>(query: string): CatalogSearch<T> {
  return { results: [], isLoading: query.length > 0 };
}
