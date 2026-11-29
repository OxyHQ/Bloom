// TS's `null` and `undefined` told apart (`.onBack`: no Back, or Bloom's own): Bloom's `none` is
// only one of them, so the file is refused rather than written with `none` for both.
import { Header, Text, view } from '@oxy.so/bloom-language';

export const Titled = view(function Titled({ showBack }: { showBack: boolean }) {
  return Header(Text('Title')).onBack(showBack ? undefined : null);
});
