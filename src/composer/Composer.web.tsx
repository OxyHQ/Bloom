import { Surface } from '../surface/Surface.web';
import { Button } from '../button/Button.web';
import React from 'react';

import { ComposerPillBase } from '../composer-panel/ComposerPillBase';
import { ComposerPopover } from '../composer-panel/ComposerPopover.web';
import * as Dropdown from '../dropdown-menu/index.web';
import {
  ComposerDropdownContext,
  ComposerPopoverContext,
  ComposerButtonContext,
} from '../composer-panel/context';
import type { ComposerProps } from '../composer-panel/types';

/** A conversation’s draft and message controls, using this platform’s menu host. */
export function Composer({ layout = 'chat', ...props }: ComposerProps) {
  return (
    <ComposerButtonContext.Provider value={Button}>
      <ComposerPopoverContext.Provider value={ComposerPopover}>
        <ComposerDropdownContext.Provider value={Dropdown}>
          <ComposerPillBase plateSurface={Surface} {...props} layout={layout} />
        </ComposerDropdownContext.Provider>
      </ComposerPopoverContext.Provider>
    </ComposerButtonContext.Provider>
  );
}
Composer.displayName = 'Composer';
