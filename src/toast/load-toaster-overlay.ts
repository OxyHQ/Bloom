import { lazyPart } from '../hooks/use-lazy-part';

/**
 * The rows, their positioners and the platform host (`ToasterOverlay`) render only
 * while a toast is on screen, so they load with the first toast instead of with
 * the app.
 */
export const toasterOverlay = lazyPart(() =>
  import('./ToasterOverlay').then((module) => module.ToasterOverlay),
);
