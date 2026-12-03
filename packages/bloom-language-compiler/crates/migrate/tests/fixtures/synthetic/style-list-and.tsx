// `dim && { opacity: 0.5 }` in a TS component's style list: JS hands React Native `false` or the
// object, and it skips the `false`; in Bloom it is the object or none.
import { Embed, VStack, view } from '@oxy.so/bloom-language';
import { CountLabel } from './count-label';

export const Dimmed = view(function Dimmed({ dim }: { dim: boolean }) {
  return VStack(Embed(<CountLabel tone="muted" style={[{ padding: 4 }, dim && { opacity: 0.5 }]}>{1}</CountLabel>));
});
