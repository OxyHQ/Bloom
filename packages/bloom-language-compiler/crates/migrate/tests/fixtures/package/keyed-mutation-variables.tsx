// A mutation's `variables` (the last call's input, jobs/create's `publishingIntent`) is a state
// the perform's start sets; `isError` is its `error`.
import { useMutation } from '@tanstack/react-query';
import { Button, Text, VStack, view } from '@oxy.so/bloom-language';
import { jobs } from './jobs';

export const Create = view(function Create() {
  const createMutation = useMutation({
    mutationFn: (payload: { id: string; publish: boolean }) => jobs.create(payload),
  });
  const publishing = createMutation.variables?.publish === true;
  return VStack(
    Text(createMutation.isError ? 'failed' : 'ok'),
    Button(Text('Publish'))
      .loading(createMutation.isPending && publishing)
      .onPress(() => createMutation.mutate({ id: 'a', publish: true })),
  );
});
