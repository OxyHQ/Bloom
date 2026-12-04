import React from 'react';

import { Composer } from '../composer/Composer.web';
import type { ComposerPillProps } from './types';

/** Retains the pill layout for existing callers. */
export function ComposerPill({ layout = 'pill', ...props }: ComposerPillProps) {
  return <Composer {...props} layout={layout} />;
}
