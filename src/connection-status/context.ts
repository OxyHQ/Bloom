import { createContext, useContext } from 'react';

/** Null outside the Bloom root, zero when its content starts at the window edge. */
export const ConnectionNoticeContext = createContext<number | null>(null);

/** Distance from the top of the window to the content below the connection notice. */
export function useConnectionNoticeHeight(): number {
  return useContext(ConnectionNoticeContext) ?? 0;
}
