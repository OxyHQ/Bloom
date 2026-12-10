// What the emitted modules of this project import from the DOM runtime, untyped: the test is about
// the project's own boundary, not the runtime's types.
export type Node = unknown;
export declare const $derive: <T>(compute: () => T) => () => T;
export declare const $r: <T>(read: () => T) => () => T;
export declare const Text: (...args: unknown[]) => Node;
export declare const VStack: (...args: unknown[]) => Node;
