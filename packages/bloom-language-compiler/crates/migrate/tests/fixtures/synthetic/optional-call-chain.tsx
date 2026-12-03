// `f?.(x)` inside a longer chain stays the optional call TS wrote (`window.matchMedia?.(q).matches`):
// where `matchMedia` is absent the chain is `none`, never a throw at module load.
import { Text, view } from '@oxy.so/bloom-language';

const canHover = typeof window !== 'undefined' && window.matchMedia?.('(any-hover: hover)').matches === true;

export const Hover = view(function Hover() {
  return Text(canHover ? 'hover' : 'touch');
});
