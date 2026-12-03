import { useMemo, type ReactNode } from 'react';
import { IS_WEB } from '../styles/platform';
import { LineFitContext } from './context';
import { NativeFittedText } from './FittedText';
import { WebFittedText } from './WebFittedText';

const Paragraph = IS_WEB ? WebFittedText : NativeFittedText;

export function LineFitProvider({ width, children }: { width: number; children: ReactNode }) {
  const fit = useMemo(() => ({ width, Paragraph }), [width]);
  return <LineFitContext.Provider value={fit}>{children}</LineFitContext.Provider>;
}
