import { RAISED_FILL_CASES, SURFACE_FILL_CASES } from './surface-fill.cases';
import { describeWebParity } from './support/web';

describeWebParity('The surface fill', SURFACE_FILL_CASES);
describeWebParity('The level above the surface', RAISED_FILL_CASES);
