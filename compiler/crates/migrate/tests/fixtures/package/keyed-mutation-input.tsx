// A mutation whose input TS destructures (jobs/mine): Bloom's `Mutation` takes the record,
// `{ (arg: { id: String, action: JobAction }) in let { id, action } = arg … }`; `onMutate` is the
// perform's start; `jobs[action](id)` over the local union is a `switch` of its cases; a
// dependency list reads the mutation.
import { useCallback, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Button, Text, VStack, view } from '@oxy.so/bloom-language';

type JobAction = 'publish' | 'pause';

import { jobs } from './jobs';

export const Jobs = view(function Jobs() {
  const [pendingId, setPendingId] = useState<string | null>(null);
  const actionMutation = useMutation({
    mutationFn: ({ id, action }: { id: string; action: JobAction }) => jobs[action](id),
    onMutate: ({ id }) => setPendingId(id),
    onSettled: () => setPendingId(null),
  });
  const run = useCallback((id: string, kind: JobAction) => actionMutation.mutate({ id, action: kind }), [actionMutation]);
  return VStack(
    Text(pendingId ?? 'idle'),
    Button(Text('Publish')).disabled(actionMutation.isPending).onPress(() => run('a', 'publish')),
  );
});
