/** A TS hook whose result Bloom reads as TS values (foreign-enumerated.tsx). */
export declare function usePeopleSearch(): {
  results: Array<{ id: string; name: string }> & { total: number };
  loading: boolean;
};
