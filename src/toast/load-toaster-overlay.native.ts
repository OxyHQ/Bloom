import { loadedPart } from '../hooks/use-lazy-part';
import { ToasterOverlay } from './ToasterOverlay';

/**
 * Native links the overlay statically: an app's native bundle is one file, so
 * loading it lazily would save nothing and cost the first toast a frame.
 */
export const toasterOverlay = loadedPart(ToasterOverlay);
