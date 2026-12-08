// A number a TS component draws as its child (`<CountLabel>{count}</CountLabel>`): React Native
// draws it as its text, so it is the text node of its string.
import { VStack, view, Embed } from '@oxy.so/bloom-language';
import { CountLabel } from './count-label';

export const Count = view(function Count({ count }: { count: number }) {
  return VStack(Embed(<CountLabel tone="muted">{count}</CountLabel>));
});
