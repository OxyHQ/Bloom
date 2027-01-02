import { Button } from '../button';
import { AssistantButtonBase } from './assistant/base';
import type { AssistantButtonProps } from './assistant/types';
import { Caption } from './assistant/Caption';
import { Spectrum } from './assistant/Spectrum';

export function AssistantButton(props: AssistantButtonProps) {
  return <AssistantButtonBase {...props} Button={Button} Caption={Caption} Spectrum={Spectrum} />;
}
