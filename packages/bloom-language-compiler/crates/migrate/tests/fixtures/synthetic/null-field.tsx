// A record field TS declares `T | null` is `@jsNull` (an optional one `@jsNull var … = none`), so TS builds it with `null`.
import { Text, view } from '@oxy.so/bloom-language';

export interface Counts {
  replies: number | null;
  likes: number;
  saves?: number | null;
}

export const Count = view(function Count(props: { counts: Counts }) {
  return Text(String(props.counts.replies ?? props.counts.likes));
});
