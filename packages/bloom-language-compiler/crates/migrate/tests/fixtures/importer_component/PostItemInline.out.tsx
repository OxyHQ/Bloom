import { useCallback } from 'react';
import { Pressable, View } from 'react-native';
import { toElement } from '@oxy.so/bloom-language/core';
import { PostCorrectionNotice } from './PostCorrectionNotice.bloom';

// Each migrated view drawn through a component of this module's own (never an inline
// `toElement(X({ … }))` in a render, which makes the React Compiler skip the component).
const PostCorrectionNoticeView = (props: Parameters<typeof PostCorrectionNotice> extends [] ? Record<string, never> : NonNullable<Parameters<typeof PostCorrectionNotice>[number]>) => toElement((PostCorrectionNotice as (...args: unknown[]) => ReturnType<typeof PostCorrectionNotice>)(props));

type Props = { post: { id: string; metadata?: Record<string, any> }; onRepost: (o: { quotesDisabled: boolean }) => void };

/** Mention's PostItem (reduced): a manual memo reads `metadata`, and a value read from it is handed to a migrated view. */
export function PostItem({ post, onRepost }: Props) {
  const metadata = post?.metadata ?? {};
  const corrections = metadata.corrections;
  const handleRepost = useCallback(() => {
    onRepost({ quotesDisabled: Boolean(metadata.quotesDisabled) });
  }, [onRepost, metadata.quotesDisabled]);
  return (
    <View>
      <Pressable onPress={handleRepost} />
      {corrections ? <PostCorrectionNoticeView count={corrections.count} key={post.id} /> : null}
    </View>
  );
}
