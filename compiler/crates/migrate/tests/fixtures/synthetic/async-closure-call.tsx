// A local `async` arrow called unawaited (`toggle(on);`, `() => toggle(on)`): the closure is
// `async throws` (its await may reject), so the call is a task that awaits it with `try`,
// and the rejection stays unhandled, as TS's was.
import { Text, VStack, view } from '@oxy.so/bloom-language';
import { useEffect } from 'react';
import { save, unsave } from './api';

export const SaveRow = view(function SaveRow({ id, on }: { id: string; on: boolean }) {
  useEffect(() => {
    const toggle = async (next: boolean) => {
      if (next) await save(id);
      else await unsave(id);
    };
    toggle(on);
  }, [id, on]);
  return VStack(Text(id));
});
