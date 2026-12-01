import { describeNativeParity } from './support/native';
import { RAISED_FILL_CASES, SURFACE_FILL_CASES } from './surface-fill.cases';

describeNativeParity('The surface fill', SURFACE_FILL_CASES);
describeNativeParity('The level above the surface', RAISED_FILL_CASES);
