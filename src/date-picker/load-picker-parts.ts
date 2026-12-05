import { lazyPart } from '../hooks/use-lazy-part';

/** The open panel's parts (`picker-parts`), loaded the first time a picker opens. */
export const datePickerParts = lazyPart(() => import('./picker-parts'));
