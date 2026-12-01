// Bloom's overlays and feedback as named stand-ins: what reaches them is the prop contract under test.
export const AlertDialog = 'AlertDialog';
export const ConnectionStatusToasts = 'ConnectionStatusToasts';
export const Popover = 'Popover';
export const PopoverTrigger = 'PopoverTrigger';
export const PopoverContent = 'PopoverContent';

/** Bloom's `toast`: each call recorded as `[method, content, options]`. */
export const toastCalls: unknown[][] = [];
const record =
  (method: string) =>
  (...args: unknown[]): string => {
    // As called: an absent options argument is not recorded as `undefined`.
    toastCalls.push([method, ...args]);
    return `t${toastCalls.length}`;
  };
export const toast = Object.assign(record('toast'), {
  success: record('success'),
  error: record('error'),
  warning: record('warning'),
  info: record('info'),
  loading: record('loading'),
  promise: record('promise'),
  dismiss: record('dismiss'),
  wiggle: record('wiggle'),
  custom: record('custom'),
});
