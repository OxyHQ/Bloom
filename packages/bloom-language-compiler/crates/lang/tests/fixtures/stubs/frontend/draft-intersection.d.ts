/** Mention's `DraftBox`: what a draft and each of its thread items carry. */
export interface NoteBox {
  mediaIds: string[];
  pollTitle?: string;
  showPoll: boolean;
}

/** Mention's `Draft`: its thread items are the box and their own fields, an intersection. */
export interface Note extends NoteBox {
  id: string;
  items: Array<NoteBox & { id: string; text: string }>;
}
