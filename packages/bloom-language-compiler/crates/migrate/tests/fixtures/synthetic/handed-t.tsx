// `t` handed to a TS helper that localizes itself now and takes no `t` (main's ruling (a)): the
// argument goes.
import { Text, view } from '@oxy.so/bloom-language';
import { notify } from './api';

export const Notice = view(function Notice({ t }: { t: string }) {
  return Text('Notify').onPress(() => notify({ text: 'saved', t }));
});
