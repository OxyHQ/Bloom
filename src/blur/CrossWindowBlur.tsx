import type { ReactNode } from 'react';

import type { useWindowedBlurTarget } from './blur-target';

export interface CrossWindowBlurProps {
  source: ReturnType<typeof useWindowedBlurTarget>;
  children: ReactNode;
}

export function CrossWindowBlur({ children }: CrossWindowBlurProps) {
  return children;
}
