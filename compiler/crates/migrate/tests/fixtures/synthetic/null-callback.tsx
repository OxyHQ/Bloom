// A callback prop whose parameter TS declares `T | null`: `(@jsNull String?) -> Unit`, so a TS
// setter of `string | null` fits and Bloom hands it `null` for nothing.
import { Button, Text, view } from '@oxy.so/bloom-language';

export const LanePicker = view(function LanePicker({ onSelect }: { onSelect: (id: string | null) => void }) {
  return Button(Text('None')).onPress(() => onSelect(null));
});
