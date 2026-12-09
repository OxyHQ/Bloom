// The store under a Bloom `@Observable final class`, React-free: the one class the React path
// (`@oxy.so/bloom-language`, `/core`) and the DOM runtime (`/dom`) both export, never a copy, so
// `instanceof` and a model shared by a React screen and a DOM screen keep working. It imports
// nothing: the DOM runtime embedded in the compiler is this directory.

/**
 * The store under a Bloom `@Observable final class` (ADR 0002, section 5): its fields
 * are plain properties, read directly, and written through `$set`, which tells the views
 * that read that field to draw again. No proxies: bloomc knows at compile time which
 * fields each view reads, and subscribes it to those only (`useObserved` on the React path,
 * `$observed` on the DOM). A read it cannot see from the view (a model reached through another
 * model's member) is `$get`, which the DOM tracks where it runs.
 *
 * ```ts
 * class FeedModel extends Observable { posts: readonly Post[] = []; }
 * model.$set('posts', next); // only views that read `posts` draw again
 * ```
 */
export class Observable {
  /** Who is told of a `$get`: the DOM runtime (`reactive.ts`), which subscribes the computation reading. None on the React path. */
  static $reader: ((model: Observable, field: string) => void) | null = null;

  /** Each field's version: it goes up on every write that changes the field. */
  private $versions: Record<string, number> = {};
  private $listeners: Map<string, Set<() => void>> = new Map();

  /**
   * Reads `field` where no view's `$observed` covers it (a member of another model reading this one: `self.session.isAuthResolved`,
   * Swift's `@Observable` tracks it): the computation around the read draws again when the field changes.
   */
  $get<K extends keyof this & string>(field: K): this[K] {
    Observable.$reader?.(this, field);
    return this[field];
  }

  /** Writes `field` and notifies its readers, unless the value is the same one. */
  $set<K extends keyof this & string>(field: K, value: this[K]): void {
    if (Object.is(this[field], value)) return;
    this[field] = value;
    this.$versions[field] = (this.$versions[field] ?? 0) + 1;
    const listeners = this.$listeners.get(field);
    if (listeners) for (const listener of [...listeners]) listener();
  }

  /** Calls `listener` when one of `fields` changes; returns the unsubscribe. */
  $subscribe(fields: readonly string[], listener: () => void): () => void {
    for (const field of fields) {
      let set = this.$listeners.get(field);
      if (!set) {
        set = new Set();
        this.$listeners.set(field, set);
      }
      set.add(listener);
    }
    return () => {
      for (const field of fields) this.$listeners.get(field)?.delete(listener);
    };
  }

  /** A number that changes whenever one of `fields` does (the sum of their versions). */
  $version(fields: readonly string[]): number {
    let sum = 0;
    for (const field of fields) sum += this.$versions[field] ?? 0;
    return sum;
  }
}
