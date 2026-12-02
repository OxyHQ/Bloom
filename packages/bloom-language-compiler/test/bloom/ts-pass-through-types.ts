// TS DTOs a Bloom struct is fit to as they are (`ts-pass-through.bloom`).
export interface Price {
  amount: number;
  currency: string;
}
export interface Commerce {
  price: Price;
}
export interface Post {
  id: string;
  text: string;
  commerce?: Commerce | null;
  replies: Post[];
  secret: string;
}
