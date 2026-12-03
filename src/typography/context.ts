import { createContext, type ComponentType } from 'react';
import type { TextProps } from 'react-native';

/** The bubble supplies its paragraph renderer so ordinary text never loads line measurement. */
export const LineFitContext = createContext<{
  width: number;
  Paragraph: ComponentType<TextProps & { constraintWidth: number }>;
} | null>(null);
