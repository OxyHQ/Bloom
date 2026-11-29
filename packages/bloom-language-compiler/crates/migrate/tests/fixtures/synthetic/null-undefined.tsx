// TS's `null` and `undefined` told apart where Bloom has no spelling for the difference: Bloom's
// `none` is only one of them, so the file is refused rather than written with `none` for both.
import { Text, view } from '@oxy.so/bloom-language';

function track(at: string | null | undefined): void {
  console.log(at === null ? 'cleared' : 'kept');
}

export function markSeen(seen: boolean): void {
  track(seen ? undefined : null);
}

export const Tracked = view(function Tracked() {
  return Text('Title');
});
