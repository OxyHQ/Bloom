---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Breaking
---

- BloomSocial's stories viewer: `onReply` is `(user, item, words) async -> Bool`, whether the reply went. One that did not keeps its
  words in the field, marked "Not sent" with a retry (the story holds still meanwhile), instead of clearing them and losing the reply.
- The viewer's heart is the item's `liked` as the app has it now (`storyItemLiked`), no longer a press the viewer kept: the app marks
  it at once through a `Mutation`'s optimistic edit, and the `Mutation`'s rollback puts it back when the server refuses (a failed like
  showed as liked). `storyLiked(_:_:)` is gone.
