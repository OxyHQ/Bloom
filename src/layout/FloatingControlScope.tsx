import { createContext, useContext, type ReactNode } from 'react';
import { BloomScope } from '../appearance';
import { BUTTON_GEOMETRY, floatingControlSize } from '../button/shared';
import { LensMaterialProvider } from '../floating/lens/lens-material';
import { useTouchInput } from '../styles/pointer';

const FloatingFooter = createContext(false);

export const useFloatingFooter = () => useContext(FloatingFooter);

export function useFloatingControlMetrics() {
  const touch = useTouchInput();
  const size = floatingControlSize(touch);
  return { touch, size, height: BUTTON_GEOMETRY[size].height };
}

/** A floating chrome region negotiates one material and control size for all its contents. */
export function FloatingControlScope({
  size,
  footer = false,
  children,
}: {
  footer?: boolean;
  size: ReturnType<typeof floatingControlSize>;
  children: ReactNode;
}) {
  return (
    <LensMaterialProvider value="lens">
      <FloatingFooter.Provider value={footer}>
        <BloomScope size={size}>{children}</BloomScope>
      </FloatingFooter.Provider>
    </LensMaterialProvider>
  );
}
