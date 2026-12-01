// TS object types passed through to Bloom structs as they are (emit/ts_struct_pass_through).
export interface Reply {
  id: string;
  text: string;
  replies: Reply[];
  parent?: Reply | null;
  editedAt: number;
}
export interface Thread {
  id: string;
  root: Reply;
  commerce?: { price: number; currency: string };
}
export function loadThread(id: string): Thread;
