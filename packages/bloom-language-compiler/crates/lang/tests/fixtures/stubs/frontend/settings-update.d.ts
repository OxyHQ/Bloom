// TS functions taking an object (a settings patch), a generic value (a mutation's variables) and a
// function (`closure_ts_object.rs`).
export interface SettingsPatch {
  goldReputationCheck?: boolean;
  theme?: string;
}
export declare function update(patch: SettingsPatch): void;
export declare function updateOmit(patch: Omit<SettingsPatch, 'theme'>): void;
export declare function patchAny<T>(value: T): void;
export declare function later(run: () => unknown): void;
export declare function onChange(handler: (value: boolean) => void): void;
