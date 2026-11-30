// A TS component's children of text and values are the `children` string React hands it: JSX's
// whitespace (each line trimmed at its line breaks, joined by a space), values interpolated.
import { Embed, VStack, toElement } from '@oxy.so/bloom-language';
import { SectionHeading } from './heading';

interface RoomProps {
  count: number;
  handle: string;
}

export function Room({ count, handle }: RoomProps) {
  return toElement(
    VStack(
      Embed(<SectionHeading>Host</SectionHeading>),
      Embed(<SectionHeading>Participants ({count})</SectionHeading>),
      Embed(
        <SectionHeading level={2}>
          Accounts in
          this pack · @{handle}
        </SectionHeading>,
      ),
    ),
  );
}
