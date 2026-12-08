/** A TS module's own post, as a shared-types package declares one. */
export interface Post {
  readonly id: string;
  readonly visibility: 'public' | 'followers';
}

export function postKey(post: Post): string {
  return `${post.visibility}:${post.id}`;
}
