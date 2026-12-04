// `.onBack(null)` is no Back and `.onBack(undefined)` Bloom's own: Swift's
// `.navigationBarBackButtonHidden(_:)` says the first; a handler stays `.onBack(handler)`.
import { TopToolbar, Text, VStack, view } from '@oxy.so/bloom-language';

export const Titled = view(function Titled({ showBack, close }: { showBack: boolean; close: () => void }) {
  return VStack(
    TopToolbar(Text('Root')).onBack(showBack ? undefined : null),
    TopToolbar(Text('Sheet')).onBack(null),
    TopToolbar(Text('Closable')).onBack(showBack ? close : null),
  );
});
