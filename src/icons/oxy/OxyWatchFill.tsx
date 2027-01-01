import { createSinglePathSVG } from '../TEMPLATE';
import { watchReflection, watchScreen } from './watch-shape';

export const OxyWatchFill = createSinglePathSVG({
  path: watchScreen + watchReflection,
});
