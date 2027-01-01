import { createSinglePathSVG } from '../TEMPLATE';
import { watchReflection, watchScreen } from './watch-shape';

// Reverse winding cuts out only the screen, leaving the original rim and reflection.
const inset =
  'M12 5.62C10.21 5.62 8.89 5.63 7.96 5.68C6.14 5.77 5.39 6.12 4.77 6.75C4.14 7.38 3.86 8.14 3.8 9.82C3.77 10.47 3.77 11.12 3.77 12C3.77 12.88 3.77 13.53 3.8 14.18C3.86 15.86 4.14 16.62 4.77 17.25C5.39 17.88 6.14 18.23 7.96 18.32C8.89 18.37 10.21 18.38 12 18.38C13.79 18.38 15.11 18.37 16.04 18.32C17.86 18.23 18.61 17.88 19.23 17.25C19.86 16.62 20.14 15.86 20.2 14.18C20.23 13.53 20.23 12.88 20.23 12C20.23 11.12 20.23 10.47 20.2 9.82C20.14 8.14 19.86 7.38 19.23 6.75C18.61 6.12 17.86 5.77 16.04 5.68C15.11 5.63 13.79 5.62 12 5.62Z';

export const OxyWatch = createSinglePathSVG({
  path: watchScreen + inset + watchReflection,
});
