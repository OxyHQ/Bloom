import { useContext, useSyncExternalStore } from 'react';
import { NO_INSET, NO_SUBSCRIPTION } from '../layout/edge-store';
import { BottomToolbarContext } from './context';

/**
 * Clearance for the last scroll item: measured bottom toolbar height plus bottomInset.
 * Use as contentContainerStyle.paddingBottom. Returns 0 without a provider or
 * once the bottom toolbar unmounts; does not include the decorative gradient tail.
 */
export function useBottomToolbarInset(): number {
  const store = useContext(BottomToolbarContext);
  return useSyncExternalStore(
    store?.subscribe ?? NO_SUBSCRIPTION,
    store?.getInset ?? NO_INSET,
    store?.getInset ?? NO_INSET,
  );
}
