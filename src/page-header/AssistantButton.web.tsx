import type { PropsWithChildren } from 'react';
import { Button } from '../button/index.web';
import { AssistantButtonBase } from './assistant/base';
import type { AssistantButtonProps } from './assistant/types';
import { Caption } from './assistant/Caption.web';
import { Spectrum } from './assistant/Spectrum.web';

export function AssistantButton(props: AssistantButtonProps) {
  return (
    <AssistantButtonBase
      {...props}
      Edge={Edge}
      Button={Button}
      Caption={Caption}
      Spectrum={Spectrum}
    />
  );
}

// Paint into the entire end inset without making the document wider. The
// opposite side can spill freely over the empty space towards the title.
const end = 'var(--bloom-page-header-inset, 0px)';
function Edge({ children }: PropsWithChildren) {
  return (
    <div
      aria-hidden
      style={{
        pointerEvents: 'none',
        position: 'absolute',
        inset: 0,
        insetInlineStart: -32,
        insetInlineEnd: `calc(-1 * ${end})`,
        overflowX: 'clip',
      }}
    >
      <div style={{ position: 'absolute', inset: 0, insetInlineStart: 32, insetInlineEnd: end }}>
        {children}
      </div>
    </div>
  );
}
