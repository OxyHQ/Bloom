import type { ReactNode } from 'react';
import { toast as bloomToast, type ToastOptions } from '@oxy.so/bloom/toast';

import type { ViewNode } from './node';
import { toElement } from './render';

/**
 * What a toast says: a title, or a view that is the whole row (Bloom's custom
 * toast).
 */
export type ToastContent = string | ViewNode;

type Options = Omit<ToastOptions, 'type'>;

function content(value: ToastContent): ReactNode {
  return typeof value === 'string' ? value : toElement(value);
}

/**
 * Bloom's `toast`: a toast is an event, not a view, so it stays an imperative
 * call (from a press, an effect or a store), and Bloom's toaster draws it. Its
 * content is a title or a language view; everything else is Bloom's own.
 *
 * ```ts
 * Button(Text('Save')).onPress(() => save().then(() => toast.success('Saved')))
 * ```
 */
const TYPED = new Set(['success', 'error', 'warning', 'info', 'loading'] as const);
type Typed = 'success' | 'error' | 'warning' | 'info' | 'loading';

export const toast = Object.assign(
  (value: ToastContent, options?: ToastOptions): string | number => {
    // `toast(m, type: "error")` (the language's builtin) is Bloom's `toast.error(m)`, the call a
    // TSX toast made: the same toast, and what an app's tests mock (`toast: { error: jest.fn() }`).
    const type = options?.type;
    if (type !== undefined && TYPED.has(type as Typed)) {
      const { type: _, ...rest } = options as ToastOptions;
      return bloomToast[type as Typed](content(value), rest);
    }
    return bloomToast(content(value), options);
  },
  {
    success: (value: ToastContent, options?: Options) =>
      bloomToast.success(content(value), options),
    error: (value: ToastContent, options?: Options) => bloomToast.error(content(value), options),
    warning: (value: ToastContent, options?: Options) =>
      bloomToast.warning(content(value), options),
    info: (value: ToastContent, options?: Options) => bloomToast.info(content(value), options),
    loading: (value: ToastContent, options?: Options) =>
      bloomToast.loading(content(value), options),
    /** A view that is the whole row, with no title of Bloom's around it (Bloom's custom toast). */
    custom: (value: ViewNode, options?: Options) => bloomToast.custom(toElement(value), options),
    promise: bloomToast.promise,
    dismiss: bloomToast.dismiss,
    wiggle: bloomToast.wiggle,
  },
);
