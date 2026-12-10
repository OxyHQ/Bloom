/** Ephemeral only: kept out of the app's persisted query storage. */
export const queryPolicy = {
  staleTime: 0,
  gcTime: 0,
  retry: false,
  refetchOnWindowFocus: true,
  meta: { persist: false },
} as const;
