// TS object types a Bloom struct is fit to by its fields (emit/ts_struct_fit, check/ts_struct_fit).
export interface Fan {
  id: string;
  name?: string;
  avatar: { url: string; size: number };
  badges: { title: string; secret: string }[];
  secret: string;
}
export interface Stranger {
  name: string;
}
