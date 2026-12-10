// `ErrorBoundary { content }` on the DOM (ADR 0004): the content, or a fallback in its place when the content fails.
//
// ```swift
// ErrorBoundary { Feed() }
//   .resetKey(account.id)
//   .onError { error, info in log(error.message) }
//   .fallback { context in
//     VStack { Text("The feed failed."); Button("Try again") { context.retry() } }
//   }
// ```
//
// - **What it catches.** An error thrown while the content is drawn, and one thrown when something it reads changes and a part of it
//   is drawn again (a branch, a binding, an effect). React's boundary does the same, and does not take an error of an event handler or
//   of a task: those are the code that runs them.
// - **The compiler gives the content as a function**, not as nodes already built: the boundary builds it itself, so an error thrown
//   while it is built is the boundary's, and a retry builds it again.
// - **Retry remounts.** `context.retry()` throws away what the content had drawn, with its state and its effects, and draws it anew.
//   `retryCount` is the number of retries since the boundary was drawn or last reset.
// - **`.resetKey(k)`** retries a failed boundary when `k` changes (by `Object.is`) and leaves a healthy one as it is. It also starts
//   `retryCount` over.
// - **The fallback** is `.fallback(view)`, or `.fallback { context in view }` with `context.error`, `context.retry()` and
//   `context.retryCount`. With none, a column with a title, a message and a retry button (`.title`, `.message`, `.retryLabel`
//   change the words). It is drawn under the boundary's own environment and an error in it goes to the boundary around, not
//   to this one.
// - **`.onError { error, info in }`** tells the app once per failure. `info.componentStack` is empty: there is no component tree.
// - **It is a column** (a `VStack`, whose box modifiers it takes), where the React path draws no view of its own when it has
//   no style. The fallback and the content are the column's children, one at a time.

import { type Child, bind, el, insert } from './core';
import { m$style } from './modifiers';
import { type BloomElement, Button, own } from './nodes';
import {
  $v,
  type Catcher,
  catcherAround,
  context,
  effect,
  isGetter,
  onCleanup,
  root,
  untrack,
  type Value,
  callback,
} from './reactive';

/** What a fallback is given: the error, `retry`, and how many retries there were. */
export interface ErrorBoundaryContext {
  readonly error: Error;
  readonly errorInfo: { readonly componentStack: string };
  readonly retry: () => void;
  readonly retryCount: number;
}

type FallbackBuilder = (context: ErrorBoundaryContext) => Child;
type ErrorHandler = (error: Error, info: ErrorBoundaryContext['errorInfo']) => void;

/** The default fallback's words, in English until the per-language catalog exists (as the runtime's other words). */
const WORDS = {
  title: 'Something went wrong',
  message: 'An unexpected error occurred',
  retry: 'Try Again',
} as const;

/** What a thrown value is: an `Error`. */
function asError(thrown: unknown): Error {
  return thrown instanceof Error ? thrown : new Error(String(thrown));
}

/** `ErrorBoundary(() => [content…])`: the compiler wraps what the boundary holds in the function. */
export function ErrorBoundary(build: () => readonly Child[]): BloomElement {
  const e: BloomElement = el('div', 'bl-v bl-error-boundary');
  // What the roots made later (a retry, a fallback) need from where the boundary was made: its environment, and the boundary around.
  const given = context();
  const outer = catcherAround();

  let title: Value<string | undefined>;
  let message: Value<string | undefined>;
  let retryLabel: Value<string | undefined>;
  let fallback: Child | FallbackBuilder | undefined;
  let report: ErrorHandler | undefined;

  /** What is drawn now (the content or the fallback): its root's disposal. */
  let release: (() => void) | undefined;
  /** The failure being shown, until a retry or a reset. */
  let failure: Error | undefined;
  let retryCount = 0;
  /** The content is being built: an error is thrown on to the build, which is the one that fails. */
  let building = false;
  /** The page has applied the boundary's own modifiers (`.fallback`, `.onError`…): the first microtask after it was built. */
  let ready = false;
  let gone = false;

  const clear = (): void => {
    release?.();
    release = undefined;
    e.replaceChildren();
  };

  const catcher: Catcher = (error) => {
    if (building) throw error;
    fail(error);
  };

  const mount = (): void => {
    building = true;
    try {
      root(
        (stop) => {
          release = stop;
          insert(e, build());
        },
        true,
        given,
        catcher,
      );
    } catch (error) {
      building = false;
      fail(error);
      return;
    }
    building = false;
  };

  /** The content is drawn anew, by a retry or a reset: `count` is the retries since the boundary was drawn or reset. */
  const remount = (count: number): void => {
    failure = undefined;
    retryCount = count;
    clear();
    mount();
  };

  const retry = (): void => {
    if (failure !== undefined && !gone) remount(retryCount + 1);
  };

  const fail = (error: unknown): void => {
    // The content is gone already: another computation of it failing is the same failure.
    if (failure !== undefined || gone) return;
    failure = asError(error);
    // `bloom dev web` lists it with the page's problems (`dom/dev/client.ts`); a production page sets no hook.
    (globalThis as { __bloomDevReport?: (error: Error) => void }).__bloomDevReport?.(failure);
    clear();
    if (ready) present();
  };

  const draw = (current: ErrorBoundaryContext): Child =>
    fallback === undefined
      ? defaultFallback(current, { title, message, retryLabel })
      : isBuilder(fallback)
        ? fallback(current)
        : fallback;

  /** The fallback is drawn, and the app told. */
  const present = (): void => {
    const current: ErrorBoundaryContext = {
      error: failure as Error,
      errorInfo: { componentStack: '' },
      retry,
      retryCount,
    };
    try {
      root(
        (stop) => {
          release = stop;
          insert(e, draw(current));
        },
        true,
        given,
        outer ?? undefined,
      );
    } catch (error) {
      // A fallback that fails is the boundary around's to take, not this one's.
      clear();
      if (!outer) throw error;
      outer(error);
      return;
    }
    report?.(current.error, current.errorInfo);
  };

  mount();
  // The modifiers of the chain are applied right after this function returns: what a failure while building shows is drawn after them.
  queueMicrotask(() => {
    ready = true;
    if (failure !== undefined && !gone) present();
  });
  onCleanup(() => {
    gone = true;
    release?.();
  });

  return own(e, {
    title: (value: Value<string | undefined>) => {
      title = value;
    },
    message: (value: Value<string | undefined>) => {
      message = value;
    },
    retryLabel: (value: Value<string | undefined>) => {
      retryLabel = value;
    },
    fallback: (value: Child | FallbackBuilder) => {
      fallback = value;
    },
    onError: (handler: ErrorHandler | undefined) => {
      report = callback(handler);
    },
    // A change of the key retries a failed boundary and starts its count over; a healthy one stays as it is.
    resetKey: (key: Value<unknown>) => {
      let last = untrack(() => $v(key));
      effect(() => {
        const next = $v(key);
        if (Object.is(next, last)) return;
        last = next;
        if (failure !== undefined && !gone) untrack(() => remount(0));
      });
    },
  });
}

/** A fallback that is a function of the failure; a getter the runtime binds (a view that reads state) is a view. */
function isBuilder(fallback: Child | FallbackBuilder): fallback is FallbackBuilder {
  return typeof fallback === 'function' && !isGetter(fallback as Value<unknown>);
}

/** The default fallback: a title, a message and a retry button, announced as an alert. */
function defaultFallback(
  current: ErrorBoundaryContext,
  words: {
    readonly title: Value<string | undefined> | undefined;
    readonly message: Value<string | undefined> | undefined;
    readonly retryLabel: Value<string | undefined> | undefined;
  },
): HTMLElement {
  const box = el('div', 'bl-error-fallback');
  box.setAttribute('role', 'alert');
  const heading = el('h2', 'bl-error-title');
  bind(words.title, (value) => {
    heading.textContent = value ?? WORDS.title;
  });
  const text = el('p', 'bl-error-message');
  bind(words.message, (value) => {
    text.textContent = value ?? WORDS.message;
  });
  // Bloom's Button (ADR 0015): solid, in the accent.
  const label = document.createTextNode('');
  bind(words.retryLabel, (value) => {
    label.textContent = value ?? WORDS.retry;
  });
  const button = m$style(Button(label), 'solid');
  button.classList.add('bl-error-retry');
  button.addEventListener('click', () => current.retry());
  box.append(heading, text, button);
  return box;
}
