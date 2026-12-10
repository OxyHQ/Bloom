// TS object types read as Bloom structs with a fixed `let` (emit/fixed_let_ts_fit).
export interface Plan {
  id: string;
  paid: boolean;
}
export interface BarePlan {
  id: string;
}
export function loadPlan(id: string): Plan;
export function loadBare(id: string): BarePlan;
export interface Account {
  name: string;
  plan: BarePlan;
}
export function loadAccount(id: string): Account;
