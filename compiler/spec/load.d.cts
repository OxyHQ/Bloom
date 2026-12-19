// The types of load.cjs, for the TypeScript readers (the DOM runtime's generator and tests).
export declare const SPEC_DIR: string;
export declare const SPLIT_SECTIONS: readonly string[];
// biome-ignore lint/suspicious/noExplicitAny: the spec is free-form JSON, as JSON.parse returned it before.
export declare function entriesOf(dir: string, head?: Record<string, unknown>): Record<string, any>;
// biome-ignore lint/suspicious/noExplicitAny: as above.
export declare function specOf(dir?: string): any;
// biome-ignore lint/suspicious/noExplicitAny: as above.
export declare function modifierSignaturesOf(dir?: string): Record<string, any>;
