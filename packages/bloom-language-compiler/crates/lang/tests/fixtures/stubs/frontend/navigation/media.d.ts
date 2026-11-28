// A TS function and a record whose `null` is meant (`=== null`), with no `undefined` allowed.
export declare function openMedia(media: { id: string } | null): string;
export declare function openMaybe(media?: { id: string } | null): string;
export interface MediaSlot {
  media: { id: string } | null;
  caption?: string | null;
}
export declare function show(slot: MediaSlot): string;
