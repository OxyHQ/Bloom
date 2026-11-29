// TS object types a Bloom struct is fit to by its fields (emit/ts_struct_fit, check/ts_struct_fit).
// A name with an index signature (`@oxy.so/contracts`'s `UserNameResponse`): Bloom cannot read it.
export interface FanName {
  first?: string;
  displayName?: string;
  [key: string]: unknown;
}
export interface Fan {
  id: string;
  fullName: FanName;
  name?: string;
  avatar: { url: string; size: number };
  badges: { title: string; secret: string }[];
  secret: string;
}
export interface Stranger {
  name: string;
}
