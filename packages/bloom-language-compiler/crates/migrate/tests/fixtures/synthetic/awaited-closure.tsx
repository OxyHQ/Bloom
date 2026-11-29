// An async closure handed to a local function that awaits it (a parameter typed as a function
// returning a `Promise`): TS's rejection rejects the closure's promise into the caller's `try`,
// so the closure is `async throws` and its awaits are `try await`. A closure handed elsewhere
// keeps a bare `await`. `void (async () => { … })()` is `task { … }`, and an `if` whose test
// awaits after its head (`c && !(await f())`) awaits with `try`: the rejection propagates, as
// TS's did, and nothing catches it.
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
