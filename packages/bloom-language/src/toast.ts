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
 * Hands Bloom a toast with only the arguments it was given: an absent `options`
 * is not passed as `undefined`, so an app's mock of `@oxy.so/bloom/toast` sees
 * the call as the source wrote it (`toast.error(m)` is called with `m` alone).
 */
function show<O, C>(fn: (content: C, options?: O) => string | number, value: C, options?: O) {
  return options === undefined ? fn(value) : fn(value, options);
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
export const toast = Object.assign(
  (value: ToastContent, options?: ToastOptions): string | number =>
    show(bloomToast, content(value), options),
  {
    success: (value: ToastContent, options?: Options) =>
      show(bloomToast.success, content(value), options),
    error: (value: ToastContent, options?: Options) =>
      show(bloomToast.error, content(value), options),
    warning: (value: ToastContent, options?: Options) =>
      show(bloomToast.warning, content(value), options),
    info: (value: ToastContent, options?: Options) =>
      show(bloomToast.info, content(value), options),
    loading: (value: ToastContent, options?: Options) =>
      show(bloomToast.loading, content(value), options),
    /** A view that is the whole row, with no title of Bloom's around it (Bloom's custom toast). */
    custom: (value: ViewNode, options?: Options) =>
      show(bloomToast.custom, toElement(value), options),
    promise: bloomToast.promise,
    dismiss: bloomToast.dismiss,
    wiggle: bloomToast.wiggle,
  },
);
