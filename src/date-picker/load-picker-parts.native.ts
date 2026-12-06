import { loadedPart } from '../hooks/use-lazy-part';
import * as pickerParts from './picker-parts';

/**
 * Native links the open panel statically: an app's native bundle is one file, so
 * loading it lazily would save nothing and delay the first open by a frame.
 */
export const datePickerParts = loadedPart(pickerParts);
