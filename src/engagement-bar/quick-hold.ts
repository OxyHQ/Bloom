import type { ComponentRef } from 'react';
import type { View } from 'react-native';
import type { QuickRecipient, QuickSendOptions } from './types';

export type Point = { x: number; y: number };
export type Box = Point & { width: number; height: number };
export const HOLD_MS = 500;
export const SLOP = 10;
export const LIMIT = 4;

/** Keep the same target and callback throughout one presentation. */
export function quickRecipients(people: readonly QuickRecipient[]) {
  const row: QuickRecipient[] = [];
  for (const person of people) {
    const id = person.id.trim();
    const name = person.name.trim();
    if (!id || !name || row.some((item) => item.id === id)) continue;
    row.push({ id, name, picture: person.picture, onSend: person.onSend });
    if (row.length === LIMIT) break;
  }
  return row;
}

export function contains(box: Box, { x, y }: Point) {
  return x >= box.x && y >= box.y && x < box.x + box.width && y < box.y + box.height;
}

export function moved(a: Point, b: Point) {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2 > SLOP * SLOP;
}

/**
 * Exists only between a hold and its dismissal. The stream starts before the
 * lazy overlay mounts, so even a lift during a cold import has a destination.
 */
export class QuickHold {
  private readonly controller = new AbortController();
  readonly signal = this.controller.signal;
  readonly people: Promise<QuickRecipient[]>;
  private track?: (point: Point, released: boolean) => void;
  private held: boolean;

  constructor(
    readonly options: QuickSendOptions,
    readonly source: ComponentRef<typeof View>,
    private readonly origin: Point | undefined,
    readonly more: { label: string; onPress: () => void } | undefined,
    private readonly close: () => void,
  ) {
    this.held = !!origin;
    this.people = this.read();
  }

  private async read() {
    try {
      const cached = quickRecipients(this.options.recent?.() ?? []);
      if (cached.length || !this.options.suggestions) return cached;
      const people = await this.options.suggestions(this.signal);
      return this.signal.aborted ? [] : quickRecipients(people);
    } catch (error) {
      if (!this.signal.aborted) this.options.onError?.(error);
      return [];
    }
  }

  listen(listener: (point: Point, released: boolean) => void) {
    this.track = listener;
    return () => {
      this.track = undefined;
    };
  }

  pointer(point: Point, released = false) {
    if (!this.held || this.signal.aborted) return;
    if (released) this.held = false;
    if (this.track) this.track(point, released);
    else if (released && this.origin && moved(this.origin, point)) this.dismiss();
  }

  dismiss = () => {
    if (this.signal.aborted) return;
    this.controller.abort();
    this.track = undefined;
    this.close();
  };

  choose(action?: QuickRecipient['onSend']) {
    if (this.signal.aborted) return;
    // Close first. A synthetic click after the release cannot deliver twice.
    this.dismiss();
    try {
      const result = action?.();
      if (result) void result.catch((error) => this.options.onError?.(error));
    } catch (error) {
      this.options.onError?.(error);
    }
  }
}
