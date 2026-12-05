import React from 'react';

import { ComposerPillBase } from '../composer-panel/ComposerPillBase';
import { ComposerPopover } from '../composer-panel/ComposerPopover';
import * as Dropdown from '../dropdown-menu/index';
import { ComposerDropdownContext, ComposerPopoverContext } from '../composer-panel/context';
import type { ComposerProps } from '../composer-panel/types';

/** A conversation’s draft and message controls, using this platform’s menu host. */
export function Composer({ layout = 'chat', ...props }: ComposerProps) {
  return (
    <ComposerPopoverContext.Provider value={ComposerPopover}>
      <ComposerDropdownContext.Provider value={Dropdown}>
        <ComposerPillBase {...props} layout={layout} />
      </ComposerDropdownContext.Provider>
    </ComposerPopoverContext.Provider>
  );
}
Composer.displayName = 'Composer';
