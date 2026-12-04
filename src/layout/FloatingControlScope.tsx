import { createContext, useContext, type ReactNode } from 'react';
import { BloomScope } from '../appearance';
import { BUTTON_GEOMETRY, floatingControlSize } from '../button/shared';
import { LensMaterialProvider } from '../floating/lens/lens-material';
import { useTouchInput } from '../styles/pointer';

const FloatingBottomToolbar = createContext(false);

export const useFloatingBottomToolbar = () => useContext(FloatingBottomToolbar);

export function useFloatingControlMetrics() {
  const touch = useTouchInput();
  const size = floatingControlSize(touch);
  return { touch, size, height: BUTTON_GEOMETRY[size].height };
}

/** A floating chrome region negotiates one material and control size for all its contents. */
export function FloatingControlScope({
  size,
  bottomToolbar = false,
  children,
}: {
  bottomToolbar?: boolean;
  size: ReturnType<typeof floatingControlSize>;
  children: ReactNode;
}) {
  return (
    <LensMaterialProvider value="lens">
      <FloatingBottomToolbar.Provider value={bottomToolbar}>
        <BloomScope size={size}>{children}</BloomScope>
      </FloatingBottomToolbar.Provider>
    </LensMaterialProvider>
  );
}
