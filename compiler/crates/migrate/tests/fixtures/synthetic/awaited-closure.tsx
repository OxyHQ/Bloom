// TS's rejections propagate as they did (main's ruling): an await outside a `try` is `try await`,
// and the closure or function around it is `async throws`, so an async closure handed to a local
// function that awaits it rejects into that function's `catch`, and an event handler's rejection
// stays unhandled, as TS's was. `void (async () => { … })()` is `task { … }`, and an `if` whose
// test awaits after its head (`c && !(await f())`) awaits with `try`: `c` still short-circuits.
import { Text, VStack, view } from '@oxy.so/bloom-language';
import { useState } from 'react';
import { confirm, load, save } from './api';

export const SaveRow = view(function SaveRow({ id }: { id: string }) {
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const action = async (operation: () => Promise<unknown>) => {
    setError('');
    try {
      await operation();
    } catch {
      setError('The action could not be completed.');
    }
  };
  return VStack(
    Text('Save').onPress(() => {
      void action(async () => {
        await save(id);
        setSaved(true);
      });
    }),
    Text('Load').onPress(async () => {
      await load(id);
    }),
    Text('Remove').onPress(() => {
      void (async () => {
        if (saved && !(await confirm('Remove?'))) return;
        setSaved(false);
      })();
    }),
    Text(saved ? 'Saved' : error),
  );
});
