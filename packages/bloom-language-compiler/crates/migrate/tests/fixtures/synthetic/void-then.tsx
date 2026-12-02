// `void p.then((v) => …)` and `void p.catch(() => {})` of a TS promise: the task awaits it with
// `try await` (a rejection `then` does not handle propagates, unhandled as TS's was), and the
// repairs still write the value bound by `then` and the `catch` TS had (its own swallow, kept).
import { Text, VStack, view } from '@oxy.so/bloom-language';
import { useState } from 'react';
import { confirm, save, unsave } from './api';

export const RemoveRow = view(function RemoveRow({ id }: { id: string }) {
  const [removed, setRemoved] = useState(false);
  return VStack(
    Text('Remove').onPress(() => {
      void confirm('Remove?').then((ok) => {
        if (ok) setRemoved(true);
      });
    }),
    Text('Save').onPress(() => {
      void save(id).catch(() => {});
    }),
    Text('Unsave').onPress(() => {
      void unsave(id);
    }),
    Text(removed ? 'Removed' : id),
  );
});
