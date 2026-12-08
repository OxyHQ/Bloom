// A TS module's own `Post` (as `@mention/shared-types` declares one) and functions that take and
// give it: a Bloom struct of the same name crosses it both ways, checked by TS.
export interface PostAuthor {
  readonly id: string;
  readonly handle: string;
}
export interface Post {
  readonly id: string;
  readonly scheduledAt?: string | null;
  readonly tags: readonly string[];
  readonly author: PostAuthor;
  readonly visibility: 'public' | 'followers';
}
export declare function scheduledDate(post: Post): Date | null;
export declare function isPastDue(posts: readonly Post[]): boolean;
export declare function loadPost(id: string): Post;
