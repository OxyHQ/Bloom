import { createContext } from 'react';

/** The available row, independent of the width of its fitted paragraphs. */
export const LineFitContext = createContext<number | null>(null);
